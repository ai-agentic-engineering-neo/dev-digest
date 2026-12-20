import { z } from 'zod';
import { Severity, Verdict } from './findings.js';
import { FindingRecord, ReviewRunTarget } from './review-api.js';

/**
 * A5 — Observability / Multi-agent contracts (L07).
 *
 * These are NEW contracts (A5 owns this file; the barrel re-exports it). They
 * sit alongside A2's `review-api.ts`:
 *   - MultiAgentRunRequest / MultiAgentRunStarted
 *                          POST /pulls/:id/multi-agent-runs (launch)
 *   - MultiAgentRun        GET /multi-agent-runs/:id and the latest read
 *   - AgentColumn          one agent's column in the multi-agent view
 *   - Conflict / ConflictTake  where agents disagree on the same file:line
 *   - AgentEstimate / AgentEstimatesQuery  GET /agents/estimates
 *   - AgentStats           per-agent quality aggregates (GET /agents/:id/stats)
 *   - CuratorResult        the cross-session memory curator outcome
 *
 * The single-document run trace itself stays in `contracts/trace.ts` (RunTrace).
 */

// ---------------------------------------------------------------------------
// Multi-Agent Review
// ---------------------------------------------------------------------------

export const AgentColumnStatus = z.enum(['running', 'done', 'failed', 'cancelled', 'deleted']);
export type AgentColumnStatus = z.infer<typeof AgentColumnStatus>;

/** One agent's result column in the multi-agent review. */
export const AgentColumn = z.object({
  run_id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  status: AgentColumnStatus,
  error: z.string().nullable(),
  verdict: Verdict.nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  findings: z.array(FindingRecord),
});
export type AgentColumn = z.infer<typeof AgentColumn>;

/** A finding an agent flagged at a location, as listed inside a take. */
export const TakeFinding = z.object({
  id: z.string(),
  title: z.string(),
  severity: Severity,
  dismissed: z.boolean(),
});
export type TakeFinding = z.infer<typeof TakeFinding>;

/** One agent's stance on a location group. */
export const ConflictTake = z.object({
  agent_id: z.string(),
  agent_name: z.string(),
  kind: z.enum(['flagged', 'not_flagged', 'failed', 'cancelled', 'running', 'deleted']),
  /** Set for `flagged` only. */
  severity: Severity.nullable(),
  /** The take's most severe finding title; null unless flagged. */
  title: z.string().nullable(),
  /** Empty unless flagged. */
  findings: z.array(TakeFinding),
});
export type ConflictTake = z.infer<typeof ConflictTake>;

/**
 * One location group (file + overlapping lines). `conflict` is true when the
 * agents disagree (one flagged it and another that ran did not, or severities
 * diverge). Computed from persisted findings; not stored.
 */
export const Conflict = z.object({
  file: z.string(),
  /** Smallest start line in the group. */
  line: z.number().int(),
  title: z.string(),
  /** Most severe in the group. */
  severity: Severity,
  conflict: z.boolean(),
  takes: z.array(ConflictTake),
});
export type Conflict = z.infer<typeof Conflict>;

/** Response of GET /multi-agent-runs/:id and the latest multi-agent read. */
export const MultiAgentRun = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int(),
  pr_title: z.string(),
  ran_at: z.string(),
  agent_count: z.number().int(),
  total_duration_ms: z.number().int().nullable(),
  total_cost_usd: z.number().nullable(),
  columns: z.array(AgentColumn),
  groups: z.array(Conflict),
});
export type MultiAgentRun = z.infer<typeof MultiAgentRun>;

/** Body of POST /pulls/:id/multi-agent-runs: up to 32 raw entries, 8 distinct agents. */
export const MultiAgentRunRequest = z.object({
  agent_ids: z
    .array(z.string().uuid())
    .min(1)
    .max(32)
    .refine((ids) => new Set(ids).size <= 8, { message: 'At most 8 distinct agents per run' }),
});
export type MultiAgentRunRequest = z.infer<typeof MultiAgentRunRequest>;

/** Response of the launch: one run per distinct agent. */
export const MultiAgentRunStarted = z.object({
  multi_agent_run_id: z.string(),
  runs: z.array(ReviewRunTarget),
});
export type MultiAgentRunStarted = z.infer<typeof MultiAgentRunStarted>;

export const EstimateBasis = z.enum(['this_pr', 'history', 'none']);
export type EstimateBasis = z.infer<typeof EstimateBasis>;

/** Expected duration and cost of one agent on a PR. */
export const AgentEstimate = z.object({
  agent_id: z.string(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  basis: EstimateBasis,
  sample: z.number().int(),
  last_summary: z.string().nullable(),
});
export type AgentEstimate = z.infer<typeof AgentEstimate>;

/** Query of GET /agents/estimates: `agent_ids` is a comma-separated list. */
export const AgentEstimatesQuery = z.object({
  pr_id: z.string().uuid(),
  agent_ids: z.preprocess(
    (v) =>
      typeof v === 'string'
        ? v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : v,
    z.array(z.string().uuid()).min(1).max(50),
  ),
});
export type AgentEstimatesQuery = z.infer<typeof AgentEstimatesQuery>;

// ---------------------------------------------------------------------------
// Per-agent Stats (GET /agents/:id/stats)
// ---------------------------------------------------------------------------

/** A single (date, value) point for a sparkline/trend. */
export const StatPoint = z.object({ label: z.string(), value: z.number() });
export type StatPoint = z.infer<typeof StatPoint>;

export const AgentStats = z.object({
  agent_id: z.string(),
  agent_name: z.string(),
  runs: z.number().int(),
  findings_total: z.number().int(),
  /** accept-rate is the headline quality signal. 0..1 over acted findings. */
  accepted: z.number().int(),
  dismissed: z.number().int(),
  pending: z.number().int(),
  accept_rate: z.number().nullable(),
  dismiss_rate: z.number().nullable(),
  avg_findings_per_run: z.number().nullable(),
  total_cost_usd: z.number().nullable(),
  avg_cost_usd: z.number().nullable(),
  avg_latency_ms: z.number().nullable(),
  findings_by_severity: z.object({
    CRITICAL: z.number().int(),
    WARNING: z.number().int(),
    SUGGESTION: z.number().int(),
  }),
  /** recent runs for a small trend chart (oldest→newest). */
  trend: z.array(StatPoint),
});
export type AgentStats = z.infer<typeof AgentStats>;

// ---------------------------------------------------------------------------
// Cross-session memory curator
// ---------------------------------------------------------------------------

/** A merge the curator performed (or would perform in dry-run). */
export const CuratorMerge = z.object({
  kept_id: z.string(),
  merged_ids: z.array(z.string()),
  content: z.string(),
  similarity: z.number(),
});
export type CuratorMerge = z.infer<typeof CuratorMerge>;

export const CuratorResult = z.object({
  scanned: z.number().int(),
  merges: z.array(CuratorMerge),
  removed: z.number().int(),
  dry_run: z.boolean(),
});
export type CuratorResult = z.infer<typeof CuratorResult>;
