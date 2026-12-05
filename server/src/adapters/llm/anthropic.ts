import Anthropic from '@anthropic-ai/sdk';
import type {
  LLMProvider,
  ModelInfo,
  CompletionRequest,
  CompletionResult,
  StructuredRequest,
  StructuredResult,
  ChatMessage,
} from '@devdigest/shared';
import { toJsonSchema, parseWithRepair, StructuredOutputError } from '../../platform/structured.js';
import { estimateCost } from './pricing.js';
import { ExternalServiceError } from '../../platform/errors.js';

/** Per-request deadline; the SDK aborts the request when it passes. */
const DEFAULT_TIMEOUT = 60_000;
/** SDK retries (timeout, connection error, 408/409/429/5xx), with its own backoff. */
const SDK_MAX_RETRIES = 2;
const DEFAULT_MAX_TOKENS = 4096;

/**
 * Models that still accept `temperature`: Claude 3.x and the Claude 4 family up
 * to 4.6. Opus 4.7+, every 5.x model and Fable / Mythos answer 400 "`temperature`
 * is deprecated for this model", so for anything not matched here (newer or
 * unknown) the parameter is left out.
 */
const SAMPLING_MODELS = /^claude-(3|instant|(opus|sonnet|haiku)-4(-[0-6])?(-\d{8})?$)/;

/**
 * Models that reject a forced `tool_choice` (`tool` / `any`) with a 400:
 * Fable / Mythos 5.1+, Opus 5.5+, Sonnet 5.5+, Haiku 5.x.
 */
const NO_FORCED_TOOL_MODELS = /^claude-((fable|mythos)-5-[1-9]|(opus|sonnet)-5-[5-9]|haiku-5)/;

/** `temperature` for the request body, or nothing when the model rejects it. */
export function samplingParams(model: string, temperature: number): { temperature?: number } {
  return SAMPLING_MODELS.test(model) ? { temperature } : {};
}

/**
 * The tool choice for a structured call: forced on models that allow it, `auto`
 * (with an instruction in the system prompt) on the ones that do not.
 */
export function structuredToolChoice(
  model: string,
  toolName: string,
): { toolChoice: Anthropic.MessageCreateParams['tool_choice']; instruction: string | null } {
  if (NO_FORCED_TOOL_MODELS.test(model)) {
    return {
      toolChoice: { type: 'auto' },
      instruction: `Respond only by calling the \`${toolName}\` tool, exactly once, with no other text.`,
    };
  }
  return { toolChoice: { type: 'tool', name: toolName }, instruction: null };
}

/** Anthropic has no embeddings API; embeddings come from the OpenAI Embedder. */
function splitSystem(messages: ChatMessage[]): {
  system: string;
  rest: Anthropic.MessageParam[];
} {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const rest = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  return { system, rest };
}

/**
 * Anthropic LLMProvider.
 * - listModels: dynamic via GET /models.
 * - completeStructured: tool-use with a single tool (input_schema = our JSON
 *   schema), forced where the model allows it (`structuredToolChoice`), parse
 *   tool_use.input, Zod validate + reprompt.
 * - embed: NOT supported (throws) — use the OpenAI Embedder for vectors.
 */
export class AnthropicProvider implements LLMProvider {
  readonly id = 'anthropic' as const;
  private client: Anthropic;

  /** `client` lets tests inject a fake; by default the SDK client owns timeout and retries. */
  constructor(apiKey: string, client?: Anthropic) {
    this.client =
      client ?? new Anthropic({ apiKey, timeout: DEFAULT_TIMEOUT, maxRetries: SDK_MAX_RETRIES });
  }

  async listModels(): Promise<ModelInfo[]> {
    // SDK 0.33 exposes models.list()
    const res = await this.client.models.list();
    return res.data.map((m) => ({
      id: m.id,
      provider: 'anthropic' as const,
      label: m.display_name,
    }));
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const { system, rest } = splitSystem(req.messages);
    const res = await this.client.messages.create(
      {
        model: req.model,
        system: system || undefined,
        messages: rest,
        max_tokens: req.maxTokens ?? DEFAULT_MAX_TOKENS,
        ...samplingParams(req.model, req.temperature ?? 0.2),
      },
      req.timeoutMs ? { timeout: req.timeoutMs } : {},
    );
    const text = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    const tokensIn = res.usage.input_tokens;
    const tokensOut = res.usage.output_tokens;
    return {
      text,
      model: req.model,
      tokensIn,
      tokensOut,
      costUsd: estimateCost(req.model, tokensIn, tokensOut),
    };
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const jsonSchema = toJsonSchema(req.schema, req.schemaName);
    const toolName = req.schemaName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const maxRetries = req.maxRetries ?? 2;
    const { system: baseSystem, rest } = splitSystem(req.messages);
    const { toolChoice, instruction } = structuredToolChoice(req.model, toolName);
    const system = [baseSystem, instruction].filter(Boolean).join('\n\n');
    const messages: Anthropic.MessageParam[] = [...rest];
    let tokensIn = 0;
    let tokensOut = 0;
    let lastRaw = '';

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      const res = await this.client.messages.create(
        {
          model: req.model,
          system: system || undefined,
          messages,
          max_tokens: req.maxTokens ?? DEFAULT_MAX_TOKENS,
          ...samplingParams(req.model, req.temperature ?? 0),
          tools: [
            {
              name: toolName,
              description: `Return the result as ${req.schemaName}.`,
              input_schema: jsonSchema.schema as Anthropic.Tool.InputSchema,
            },
          ],
          tool_choice: toolChoice,
        },
        {
          ...(req.timeoutMs ? { timeout: req.timeoutMs } : {}),
          ...(req.signal ? { signal: req.signal } : {}),
        },
      );
      tokensIn += res.usage.input_tokens;
      tokensOut += res.usage.output_tokens;

      const toolUse = res.content.find(
        (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
      );
      lastRaw = toolUse ? JSON.stringify(toolUse.input) : '';

      const parsed = parseWithRepair(req.schema, lastRaw);
      if (parsed.ok) {
        return {
          data: parsed.data,
          model: req.model,
          tokensIn,
          tokensOut,
          costUsd: estimateCost(req.model, tokensIn, tokensOut),
          raw: lastRaw,
          attempts: attempt,
        };
      }
      messages.push({ role: 'assistant', content: res.content });
      // The API requires every tool_use to be answered by a tool_result in the
      // next user turn; a plain-text user message there is a 400.
      const toolUses = res.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
      );
      messages.push({
        role: 'user',
        content: toolUses.length
          ? toolUses.map((b) => ({
              type: 'tool_result' as const,
              tool_use_id: b.id,
              is_error: true,
              content: parsed.repromptMessage,
            }))
          : parsed.repromptMessage,
      });
    }

    throw new StructuredOutputError(
      'Anthropic structured output failed schema validation',
      { tokensIn, tokensOut, costUsd: estimateCost(req.model, tokensIn, tokensOut) },
      lastRaw,
      maxRetries + 1,
    );
  }

  async embed(): Promise<number[][]> {
    throw new ExternalServiceError(
      'Anthropic does not provide embeddings; use the OpenAI Embedder.',
    );
  }
}
