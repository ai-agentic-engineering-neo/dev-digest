import { z } from 'zod';
import { Severity } from './findings.js';

/**
 * A5 — Observability / Multi-agent contracts (L07).
 *
 * These are NEW contracts (A5 owns this file; the barrel re-exports it). They
 * sit alongside A2's `review-api.ts`:
 *   - MultiAgentRun        the response of POST /pulls/:id/multi-agent-run
 *   - AgentColumn          one agent's column in the multi-agent view
 *   - Conflict / ConflictTake  where agents disagree on the same file:line
 *   - AgentStats           per-agent Stats tab data (GET /agents/:id/stats)
 *   - CuratorResult        the cross-session memory curator outcome
 *
 * The single-document run trace itself stays in `contracts/trace.ts` (RunTrace).
 */

// ---------------------------------------------------------------------------
// Multi-Agent Review
// ---------------------------------------------------------------------------

/** A finding as surfaced in a multi-agent column (subset of FindingRecord). */
export const AgentColumnFinding = z.object({
  id: z.string(),
  severity: Severity,
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  kind: z.string().nullish(),
});
export type AgentColumnFinding = z.infer<typeof AgentColumnFinding>;

/** One agent's result column in the multi-agent review. */
export const AgentColumn = z.object({
  run_id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  status: z.enum(['done', 'failed', 'running']),
  verdict: z.string().nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  findings: z.array(AgentColumnFinding),
});
export type AgentColumn = z.infer<typeof AgentColumn>;

/** One agent's stance on a contended file:line. */
export const ConflictTake = z.object({
  agent_id: z.string(),
  persona: z.string(),
  /** Severity if the agent flagged it, or 'ignored' when it did not. */
  verdict: z.union([Severity, z.literal('ignored')]),
  note: z.string(),
});
export type ConflictTake = z.infer<typeof ConflictTake>;

/**
 * A conflict = a file:line that at least one agent flagged and at least one
 * other agent (that also reviewed) did NOT, OR where agents assigned divergent
 * severities. Computed from persisted findings; not stored.
 */
export const Conflict = z.object({
  file: z.string(),
  line: z.number().int(),
  title: z.string(),
  takes: z.array(ConflictTake),
});
export type Conflict = z.infer<typeof Conflict>;

/** Response of POST /pulls/:id/multi-agent-run and GET /pulls/:id/multi-agent. */
export const MultiAgentRun = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int().nullish(),
  ran_at: z.string(),
  agent_count: z.number().int(),
  total_duration_ms: z.number().int(),
  total_cost_usd: z.number().nullable(),
  columns: z.array(AgentColumn),
  conflicts: z.array(Conflict),
});
export type MultiAgentRun = z.infer<typeof MultiAgentRun>;

// ---------------------------------------------------------------------------
// Per-agent Stats (GET /agents/:id/stats)
// ---------------------------------------------------------------------------

/** A single (date, value) point for a sparkline/trend. */
export const StatPoint = z.object({ label: z.string(), value: z.number() });
export type StatPoint = z.infer<typeof StatPoint>;

/** One week of the "findings by severity" chart (ISO week, Monday start, UTC). */
export const SeverityWeek = z.object({
  week_start: z.string(),
  critical: z.number().int(),
  warning: z.number().int(),
  suggestion: z.number().int(),
});
export type SeverityWeek = z.infer<typeof SeverityWeek>;

/** A run in the agent's run history (Stats tab). */
export const AgentRunSummary = z.object({
  run_id: z.string(),
  ran_at: z.string(),
  status: z.string().nullable(),
  source: z.enum(['local', 'ci']),
  pr_number: z.number().int().nullable(),
  repo_id: z.string().nullable(),
  /** tokens in + out; null when the run recorded none. */
  tokens: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  findings: z.number().int().nullable(),
});
export type AgentRunSummary = z.infer<typeof AgentRunSummary>;

/**
 * GET /agents/:id/stats — everything the agent editor's Stats tab shows, for a
 * rolling window of `window_days` (UTC). Run history is the newest runs
 * regardless of the window.
 */
export const AgentStats = z.object({
  agent_id: z.string(),
  window_days: z.number().int(),
  runs_30d: z.number().int(),
  /** One point per UTC day, oldest first, zero-filled; label = YYYY-MM-DD. */
  runs_by_day: z.array(StatPoint),
  /** Over `done` runs with a cost. */
  avg_cost_usd: z.number().nullable(),
  /** avg_cost_usd minus the previous window's; null when that window has no costed run. */
  avg_cost_delta_usd: z.number().nullable(),
  avg_duration_ms: z.number().nullable(),
  accepted: z.number().int(),
  dismissed: z.number().int(),
  /** accepted / (accepted + dismissed); null when nothing is decided. */
  accept_rate: z.number().min(0).max(1).nullable(),
  /** The last 6 ISO weeks, current week last, zero-filled. */
  severity_by_week: z.array(SeverityWeek),
  /** Top categories by count, the rest summed as `other`. */
  findings_by_category: z.array(z.object({ category: z.string(), count: z.number().int() })),
  /** Share of the window's traced runs (traces with `skills_used`) that used each skill. */
  skills: z.object({
    traced_runs: z.number().int(),
    items: z.array(
      z.object({ skill_id: z.string(), name: z.string(), runs: z.number().int(), share: z.number() }),
    ),
  }),
  recent_runs: z.array(AgentRunSummary),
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
