import { z } from 'zod';
import { Finding, Verdict } from './findings.js';
import { Intent, SmartDiff } from './brief.js';
import { IntentCallTrace } from './trace.js';

/**
 * A2 — Review-Core API surface contracts. These extend the core
 * Review/Finding/Intent/SmartDiff contracts with the persisted/transport shapes
 * the reviewer endpoints return. A2 owns this file; the barrel re-exports it.
 *
 * Distinct from `Finding` (the raw LLM-output unit): `FindingRecord` adds the
 * persisted row identity + action timestamps so the UI can render accept/dismiss
 * state and the `review_id` it belongs to.
 */

export const FindingRecord = Finding.extend({
  review_id: z.string(),
  accepted_at: z.string().nullable(),
  dismissed_at: z.string().nullable(),
});
export type FindingRecord = z.infer<typeof FindingRecord>;

/** A persisted review with its kept findings + grounding summary. */
export const ReviewRecord = z.object({
  id: z.string(),
  pr_id: z.string(),
  agent_id: z.string().nullable(),
  run_id: z.string().nullable(),
  agent_name: z.string().nullish(),
  kind: z.enum(['summary', 'review']),
  verdict: Verdict.nullable(),
  summary: z.string().nullable(),
  score: z.number().int().nullable(),
  model: z.string().nullable(),
  grounding: z.string().nullish(),
  created_at: z.string(),
  findings: z.array(FindingRecord),
});
export type ReviewRecord = z.infer<typeof ReviewRecord>;

/**
 * Response of `POST /pulls/:id/review`. Each requested agent produces a run that
 * streams over SSE at `/runs/:runId/events`; clients subscribe per run. The
 * persisted reviews are also returned once the (synchronous) run completes.
 */
export const ReviewRunTarget = z.object({
  run_id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  /** True when the request joined the agent's in-flight run on this PR instead of starting a new one. */
  attached: z.boolean(),
});
export type ReviewRunTarget = z.infer<typeof ReviewRunTarget>;

export const ReviewRunResponse = z.object({
  pr_id: z.string(),
  runs: z.array(ReviewRunTarget),
  reviews: z.array(ReviewRecord),
});
export type ReviewRunResponse = z.infer<typeof ReviewRunResponse>;

/** Intent persisted for a PR, derived for one head SHA. */
export const PrIntentRecord = Intent.extend({
  pr_id: z.string(),
  /** PR head SHA the intent was derived for ('' for rows stored before M3). */
  head_sha: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  derived_at: z.string(),
  /** Classifier call record (no prompt text). */
  trace: IntentCallTrace.nullish(),
});
export type PrIntentRecord = z.infer<typeof PrIntentRecord>;

/** Response of `GET /pulls/:id/intent` and `POST /pulls/:id/intent`. */
export const PrIntentResponse = z.object({
  intent: PrIntentRecord.nullable(),
  /** True when `intent.head_sha` differs from the PR's current head SHA. */
  stale: z.boolean(),
  current_head_sha: z.string().nullable(),
});
export type PrIntentResponse = z.infer<typeof PrIntentResponse>;

/** Body of `POST /pulls/:id/intent`. `force` re-derives even when the stored intent is fresh. */
export const DeriveIntentInput = z.object({
  force: z.boolean().optional(),
});
export type DeriveIntentInput = z.infer<typeof DeriveIntentInput>;

/** Smart-diff response for a PR (the SmartDiff). */
export const SmartDiffResponse = SmartDiff;
export type SmartDiffResponse = z.infer<typeof SmartDiffResponse>;
