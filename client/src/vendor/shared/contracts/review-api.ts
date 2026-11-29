import { z } from 'zod';
import { Finding, Verdict } from './findings.js';
import { Intent, SmartDiff } from './brief.js';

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
});
export type ReviewRunTarget = z.infer<typeof ReviewRunTarget>;

export const ReviewRunResponse = z.object({
  pr_id: z.string(),
  runs: z.array(ReviewRunTarget),
  reviews: z.array(ReviewRecord),
});
export type ReviewRunResponse = z.infer<typeof ReviewRunResponse>;

// ---- PR intent (M3) ----
/** How well-founded an intent is; derived from the sources, never self-reported. */
export const IntentConfidence = z.enum(['explicit', 'inferred', 'weak']);
export type IntentConfidence = z.infer<typeof IntentConfidence>;

export const IntentChangeType = z.enum([
  'feature',
  'bugfix',
  'refactor',
  'chore',
  'docs',
  'test',
  'perf',
  'security',
  'unknown',
]);
export type IntentChangeType = z.infer<typeof IntentChangeType>;

export const IntentStatus = z.enum(['ready', 'failed']);
export type IntentStatus = z.infer<typeof IntentStatus>;

export const IntentSourceKind = z.enum([
  'pr_title',
  'pr_body',
  'branch',
  'commits',
  'paths',
  'issue',
  'ticket',
  'doc',
  'external_link',
]);
export type IntentSourceKind = z.infer<typeof IntentSourceKind>;

/** One thing the intent was (or could not be) derived from. */
export const IntentSource = z.object({
  kind: IntentSourceKind,
  label: z.string(),
  /** Only ever built server-side as an `https://github.com/…` URL. */
  url: z.string().nullable(),
  ref: z.string().nullable(),
  fetched: z.boolean(),
  chars: z.number().int(),
  note: z.string().nullable(),
});
export type IntentSource = z.infer<typeof IntentSource>;

export const IntentRiskKind = z.enum([
  'security',
  'dependency',
  'performance',
  'data',
  'api_contract',
  'config',
  'other',
]);
export type IntentRiskKind = z.infer<typeof IntentRiskKind>;

/**
 * A place in the PR worth a reviewer's attention. Model output over untrusted
 * PR text: a hint, never a finding. Deliberately free of `.min/.max` (it is
 * also the LLM output item, server/INSIGHTS.md 2026-11-28); limits are clamped
 * in `modules/intent/domain.ts`, which also keeps only changed paths.
 */
export const IntentRiskArea = z.object({
  kind: IntentRiskKind,
  label: z.string(),
  paths: z.array(z.string()),
});
export type IntentRiskArea = z.infer<typeof IntentRiskArea>;

/** Intent persisted for a PR (the Intent plus the metadata of how it was derived). */
export const PrIntentRecord = Intent.extend({
  pr_id: z.string(),
  status: IntentStatus,
  change_type: IntentChangeType,
  confidence: IntentConfidence,
  sources: z.array(IntentSource),
  input_hash: z.string(),
  head_sha: z.string().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  cost_usd: z.number().nullable(),
  total_cost_usd: z.number(),
  error: z.string().nullable(),
  risk_areas: z.array(IntentRiskArea),
  created_at: z.string(),
});
export type PrIntentRecord = z.infer<typeof PrIntentRecord>;

/** Response of `GET /pulls/:id/intent` and `POST /pulls/:id/intent/recompute`. */
export const PrIntentResponse = z.object({
  intent: PrIntentRecord.nullable(),
  /** Advisory: the PR changed since the record was produced. */
  stale: z.boolean(),
});
export type PrIntentResponse = z.infer<typeof PrIntentResponse>;

/**
 * LLM output of the intent classification. Deliberately free of `.min/.max`:
 * OpenRouter strict json_schema with reasoning models fails on Zod bounds
 * (server/INSIGHTS.md 2026-11-28); limits are clamped in `modules/intent/domain.ts`.
 */
export const IntentClassification = z.object({
  intent: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
  change_type: IntentChangeType,
  unclear: z.boolean(),
  risk_areas: z.array(IntentRiskArea),
});
export type IntentClassification = z.infer<typeof IntentClassification>;

/** Smart-diff response for a PR (the SmartDiff). */
export const SmartDiffResponse = SmartDiff;
export type SmartDiffResponse = z.infer<typeof SmartDiffResponse>;

/** Response of `POST /findings/:id/(accept|dismiss)`. */
export const FindingActionResponse = z.object({ finding: FindingRecord });
export type FindingActionResponse = z.infer<typeof FindingActionResponse>;

/** One in-flight run of a PR (`GET /pulls/:id/runs/active`). */
export const ActiveRun = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  ran_at: z.string().nullable(),
});
export type ActiveRun = z.infer<typeof ActiveRun>;
