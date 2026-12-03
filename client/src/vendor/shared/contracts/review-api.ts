import { z } from 'zod';
import { Finding, Verdict } from './findings.js';
import { BlastCaller, BlastRadius, DownstreamImpact, IntentDraft, IntentSource, PrHistory, SmartDiff } from './brief.js';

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

/** Intent persisted for a PR (the model's IntentDraft plus provenance, cost and staleness). */
export const PrIntentRecord = IntentDraft.extend({
  pr_id: z.string(),
  head_sha: z.string(),
  provider: z.string(),
  model: z.string(),
  prompt_version: z.number().int(),
  sources: z.array(IntentSource),
  warnings: z.array(z.string()),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int(),
  computed_at: z.string(),
  /** head moved / model or prompt version changed since computed_at. */
  stale: z.boolean(),
});
export type PrIntentRecord = z.infer<typeof PrIntentRecord>;

export const PrIntentResponse = z.object({ intent: PrIntentRecord.nullable() });
export type PrIntentResponse = z.infer<typeof PrIntentResponse>;

/** Smart-diff response for a PR (the SmartDiff). */
export const SmartDiffResponse = SmartDiff;
export type SmartDiffResponse = z.infer<typeof SmartDiffResponse>;

/** Why a blast radius is degraded (mirrors repo-intel's DegradedReason literals). */
export const BlastDegradedReason = z.enum(['flag_off', 'index_failed', 'index_partial', 'repo_too_large', 'no_data']);
export type BlastDegradedReason = z.infer<typeof BlastDegradedReason>;

/** Headline numbers of a blast radius (distinct endpoints / crons across all symbols). */
export const BlastStats = z.object({
  symbols: z.number().int(),
  callers: z.number().int(),
  /** Callers at depth > 1 (callers of callers); already included in `callers`. */
  indirect_callers: z.number().int(),
  endpoints: z.number().int(),
  crons: z.number().int(),
});
export type BlastStats = z.infer<typeof BlastStats>;

/** Precomputed facts of one caller file (from the repo-intel index). */
export const BlastFileFacts = z.object({ endpoints: z.array(z.string()), crons: z.array(z.string()) });
export type BlastFileFacts = z.infer<typeof BlastFileFacts>;

/** One changed symbol's downstream + its rank (max file_rank of its callers) for ordering. */
/**
 * A caller found at some BFS depth: depth 1 calls the changed symbol directly; depth N
 * calls `via` (the name of a depth N-1 caller). A superset of BlastCaller.
 */
export const BlastCallerHop = BlastCaller.extend({ depth: z.number().int().min(1), via: z.string() });
export type BlastCallerHop = z.infer<typeof BlastCallerHop>;

export const BlastDownstream = DownstreamImpact.extend({ rank: z.number(), callers: z.array(BlastCallerHop) });
export type BlastDownstream = z.infer<typeof BlastDownstream>;

/**
 * GET /pulls/:id/blast — the PR Brief BlastRadius plus honest degradation and the
 * numbers the UI / MCP show. A superset of BlastRadius: BlastRadius.parse(body) succeeds too.
 */
export const BlastRadiusResponse = BlastRadius.extend({
  downstream: z.array(BlastDownstream),
  stats: BlastStats,
  degraded: z.boolean(),
  reason: BlastDegradedReason.nullable(),
  /** Commit the index was built at; caller line numbers refer to it. null when unknown. */
  ref: z.string().nullable(),
  /** Server cap per symbol (repo-intel MAX_CALLERS_PER_SYMBOL). */
  max_callers_per_symbol: z.number().int(),
  /** Max BFS depth the server walked (repo-intel BFS_DEPTH); callers carry their own `depth`. */
  max_depth: z.number().int(),
  /** Facts of the returned callers' files (only files with an endpoint or cron) — graph edges. */
  facts_by_file: z.record(z.string(), BlastFileFacts),
});
export type BlastRadiusResponse = z.infer<typeof BlastRadiusResponse>;

/** GET /pulls/:id/history — merged PRs that touched the same files (from GitHub). */
export const PriorPrsResponse = PrHistory;
export type PriorPrsResponse = z.infer<typeof PriorPrsResponse>;
