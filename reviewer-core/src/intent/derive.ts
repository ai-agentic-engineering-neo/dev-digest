import type { IntentConfidence, IntentSource, LLMProvider } from '@devdigest/shared';
import { IntentDraft } from '@devdigest/shared';
import { INTENT_OUTPUT_LIMITS as O } from './constants.js';
import { clampConfidence, hasStrongSource, intentConfidenceCeiling } from './confidence.js';
import { buildIntentMessages } from './prompt.js';
import { truncate } from './sanitize.js';

/** Everything the intent model sees. The caller gathers it (GitHub, DB, repo-intel). */
export interface IntentInput {
  title: string;
  description: string | null;
  branch: string;
  base: string;
  /** Commit subjects (first line). */
  commits: string[];
  files: { path: string; additions: number; deletions: number }[];
  changedSymbols: string[];
  diffExcerpt: string;
  tickets: { ref: string; title: string; body: string | null; strength: 'closing' | 'linked' | 'branch' }[];
  /** Jira/Linear keys: referenced only, content unknown. */
  externalTickets: string[];
  docs: { path: string; content: string }[];
  sources: IntentSource[];
}

export interface IntentOutcome {
  intent: IntentDraft;
  /** Confidence ceiling the sources allowed (the model may only lower it). */
  ceiling: IntentConfidence;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  raw: string;
}

export interface DeriveIntentOptions {
  llm: LLMProvider;
  model: string;
  input: IntentInput;
  sessionId?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

const nonEmpty = (xs: string[]) => xs.map((x) => x.trim()).filter((x) => x.length > 0);

/** Applies the output caps to a parsed draft (pure). */
export function capIntentDraft(d: IntentDraft): IntentDraft {
  const bullets = (xs: string[]) =>
    nonEmpty(xs)
      .slice(0, O.bullets)
      .map((x) => truncate(x, O.bulletChars));
  return {
    intent: truncate(d.intent.trim(), O.intentChars),
    in_scope: bullets(d.in_scope),
    out_of_scope: bullets(d.out_of_scope),
    risk_areas: d.risk_areas
      .filter((r) => r.label.trim().length > 0)
      .slice(0, O.risks)
      .map((r) => ({ kind: r.kind, label: truncate(r.label.trim(), O.riskLabelChars) })),
    confidence: d.confidence,
    inferred: d.inferred,
  };
}

/** Derives the PR intent with one structured call; sources set the confidence ceiling. */
export async function deriveIntent(opts: DeriveIntentOptions): Promise<IntentOutcome> {
  const { llm, model, input } = opts;
  const res = await llm.completeStructured<IntentDraft>({
    model,
    schema: IntentDraft,
    schemaName: 'PrIntent',
    messages: buildIntentMessages(input),
    temperature: 0,
    maxTokens: 800,
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
    ...(opts.maxRetries !== undefined ? { maxRetries: opts.maxRetries } : {}),
    ...(opts.sessionId ? { sessionId: opts.sessionId } : {}),
  });

  const ceilingInput = { description: input.description, sources: input.sources };
  const ceiling = intentConfidenceCeiling(ceilingInput);
  const draft = capIntentDraft(res.data);
  let confidence = clampConfidence(draft.confidence, ceiling);
  let inferred = draft.inferred;
  if (!hasStrongSource(ceilingInput)) {
    inferred = true;
    confidence = 'low';
  }
  return {
    intent: { ...draft, confidence, inferred },
    ceiling,
    tokensIn: res.tokensIn,
    tokensOut: res.tokensOut,
    costUsd: res.costUsd,
    raw: res.raw,
  };
}
