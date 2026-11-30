import type { IntentClassification, LLMProvider } from '@devdigest/shared';
import { IntentClassification as IntentClassificationSchema } from '@devdigest/shared';
import { buildIntentPrompt, type IntentInput, type IntentPromptPart } from './prompt.js';

/**
 * classifyIntent — one structured call to a (cheap) model that derives the PR's
 * intent from PR text + file list. The injected LLM is the only side effect.
 *
 * The output schema is types only (no length/count limits); the caller caps the
 * result (server domain `capIntent`) and merges its own `sources` and
 * `missing_context`. Confidence from the model is a starting point the caller
 * may lower, never raise.
 */

/** Default reprompt budget: one repair attempt, then the call fails. */
export const DEFAULT_INTENT_MAX_RETRIES = 1;

export interface ClassifyIntentArgs {
  llm: LLMProvider;
  model: string;
  input: IntentInput;
  /** OpenRouter session id (groups the call with the review in the dashboard). */
  sessionId?: string;
  maxRetries?: number;
  /**
   * Ask OpenRouter to route only to endpoints that honour `json_schema`
   * (`provider.require_parameters`). On by default for the classifier; other
   * providers ignore it.
   */
  requireParameters?: boolean;
}

export interface ClassifyIntentResult {
  data: IntentClassification;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  attempts: number;
  /** Prompt part sizes (names + chars), for the call record. Never the text. */
  parts: IntentPromptPart[];
  raw: string;
}

export async function classifyIntent(args: ClassifyIntentArgs): Promise<ClassifyIntentResult> {
  const { messages, parts } = buildIntentPrompt(args.input);
  const res = await args.llm.completeStructured<IntentClassification>({
    model: args.model,
    schema: IntentClassificationSchema,
    schemaName: 'IntentClassification',
    messages,
    temperature: 0,
    maxRetries: args.maxRetries ?? DEFAULT_INTENT_MAX_RETRIES,
    requireParameters: args.requireParameters ?? true,
    ...(args.sessionId ? { sessionId: args.sessionId } : {}),
  });
  return {
    data: res.data,
    model: res.model,
    tokensIn: res.tokensIn,
    tokensOut: res.tokensOut,
    costUsd: res.costUsd,
    attempts: res.attempts,
    parts,
    raw: res.raw,
  };
}
