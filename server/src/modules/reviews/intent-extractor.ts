/**
 * IntentExtractor — cheap-model pre-pass that derives structured PR intent
 * from the assembled extractor input (title, body, commits, file headers).
 *
 * Contract:
 *  - `extract()` NEVER throws on LLM/parse failure paths — returns `{intent:null, trace:{...parsed:false}}`
 *  - The defensive assertion fires ONLY on programmer error (patch body leaked through B13)
 *  - All token/cost observability is captured in the returned `IntentExtractionTrace`
 */
import { Intent, type IntentExtractionTrace } from '@devdigest/shared';
import type { Provider } from '@devdigest/shared';
import { loadPromptTemplate } from '../../platform/prompts.js';
import type { Container } from '../../platform/container.js';
import type { RunLogger } from '../../platform/run-logger.js';
import type { ExtractorInput } from './intent-input.js';
import { isPromptLogVerbose, type AssembledPromptLog } from './intent-log.js';

export interface ExtractResult {
  intent: import('@devdigest/shared').Intent | null;
  trace: IntentExtractionTrace;
}

// Eagerly cache the prompt template at module scope (loadPromptTemplate is cached too,
// but calling it once at import time surfaces missing-file errors early).
let _promptTemplate: Promise<string> | undefined;
function getPromptTemplate(): Promise<string> {
  _promptTemplate ??= loadPromptTemplate('intent.system.md');
  return _promptTemplate;
}

export class IntentExtractor {
  /**
   * Extract structured PR intent from the assembled input.
   *
   * @param input - Produced by `buildExtractorInput` (B13). Must NOT contain patch bodies.
   * @param model - The LLM model identifier (e.g. 'google/gemini-2.5-flash').
   * @param provider - The LLM provider ('openai' | 'anthropic' | 'openrouter').
   * @param container - DI container (for llm() adapter and secrets).
   * @param runLog - Fan-out run logger (pre-work stage — shared across all agents).
   * @param meta - `cache` indicates whether this is a cache miss or forced recompute.
   * @returns `ExtractResult` — never throws.
   */
  async extract(
    input: ExtractorInput,
    model: string,
    provider: Provider,
    container: Container,
    runLog: RunLogger,
    meta: { cache: 'miss' | 'recompute' },
  ): Promise<ExtractResult> {
    // Defense-in-depth: catch programmer errors where B13 was bypassed and a raw
    // patch body was passed in. This should never fire in correct code — but if
    // it does, we want a loud error, not a silent data leak to the LLM.
    if (input.userPayload.includes('@@ -') && input.userPayload.includes('diff --git')) {
      throw new Error(
        'intent extractor received patch body in userPayload — only hunk headers are allowed',
      );
    }

    // Structured prompt-assembly log — safe fields only (counts, sources, no content).
    // Verbose mode (DEVDIGEST_PROMPT_LOG_VERBOSE=1) adds per-section hashes + allowlisted previews.
    const assembledLog: AssembledPromptLog = {
      correlation_id: input.correlation_id,
      model,
      provider,
      cache: meta.cache,
      sections: input.sections_meta,
      total_chars: input.total_chars,
      verbose: isPromptLogVerbose(),
    };
    runLog.tool('intent.prompt.assembled', assembledLog);

    runLog.tool('intent.extracting', {
      model,
      sources_used: input.sources_used,
    });

    let rawText = '';
    let tokensIn = 0;
    let tokensOut = 0;
    let costUsd: number | null = null;

    try {
      // Load + render the system prompt template (cached after first call)
      const systemPrompt = await getPromptTemplate();

      // Structured output — works across OpenAI, Anthropic, and OpenRouter.
      // The provider enforces the Zod schema (json_schema or forced tool-use) and
      // handles parse-with-repair internally, so we don't manually parse JSON.
      const llm = await container.llm(provider);
      const result = await llm.completeStructured({
        model,
        schema: Intent,
        schemaName: 'pr_intent',
        maxTokens: 1024,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: input.userPayload },
        ],
      });

      rawText = result.raw;
      tokensIn = result.tokensIn;
      tokensOut = result.tokensOut;
      costUsd = result.costUsd;

      runLog.tool('intent.extracted', {
        tokens_in: tokensIn,
        tokens_out: tokensOut,
        cost_usd: costUsd,
        confidence: result.data.confidence,
      });

      return {
        intent: result.data,
        trace: {
          model,
          tokens_in: tokensIn,
          tokens_out: tokensOut,
          cost_usd: costUsd,
          parsed: true,
          raw_output: rawText,
          prompt_components: input.prompt_components,
          sources_used: input.sources_used,
          cache: meta.cache,
        },
      };
    } catch (err) {
      // LLM call or structured-output repair-loop failed — log and return null intent.
      // The provider exhausts internal retries before throwing.
      const msg = (err as Error).message;
      runLog.error(`intent.extracting failed — LLM error: ${msg}`);
      return {
        intent: null,
        trace: {
          model,
          tokens_in: tokensIn,
          tokens_out: tokensOut,
          cost_usd: costUsd,
          parsed: false,
          validation_errors: [`LLM error: ${msg}`],
          raw_output: rawText,
          prompt_components: input.prompt_components,
          sources_used: input.sources_used,
          cache: meta.cache,
        },
      };
    }
  }
}
