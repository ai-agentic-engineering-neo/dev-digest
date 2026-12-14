import { z } from 'zod';
import { Severity } from './findings.js';
import { FindingRecord } from './review-api.js';
import { AgentRunStatus } from './trace.js';

/**
 * A5 — Observability / Multi-agent contracts (L07).
 *
 * These are NEW contracts (A5 owns this file; the barrel re-exports it). They
 * sit alongside A2's `review-api.ts`:
 *   - MultiAgentRun        the response of GET /multi-agent-runs/:id (started by
 *                          POST /pulls/:id/review with `agentIds`)
 *   - AgentColumn          one agent's column in the multi-agent view
 *   - FindingGroup         similar findings from different agents (computed)
 *   - Conflict / ConflictTake  where agents disagree on a location
 *   - AgentStats           per-agent quality aggregates (GET /agents/:id/stats)
 *   - CuratorResult        the cross-session memory curator outcome
 *
 * The single-document run trace itself stays in `contracts/trace.ts` (RunTrace).
 */

// ---------------------------------------------------------------------------
// Multi-Agent Review
// ---------------------------------------------------------------------------

/** One agent's result column in the multi-agent review. */
export const AgentColumn = z.object({
  run_id: z.string(),
  /** Null when the agent was deleted after the run (name is kept in the link row). */
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  status: AgentRunStatus,
  error: z.string().nullable(),
  verdict: z.string().nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  findings: z.array(FindingRecord),
});
export type AgentColumn = z.infer<typeof AgentColumn>;

/** Overall status of a multi-agent run, derived from its agent runs. */
export const MultiAgentRunStatus = z.enum(['running', 'done', 'partial', 'failed', 'cancelled']);
export type MultiAgentRunStatus = z.infer<typeof MultiAgentRunStatus>;

/** One original finding inside a group; kept unchanged. */
export const FindingGroupMember = z.object({
  finding_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  run_id: z.string(),
  severity: Severity,
  confidence: z.number(),
  title: z.string(),
  rationale: z.string(),
  suggestion: z.string().nullable(),
});
export type FindingGroupMember = z.infer<typeof FindingGroupMember>;

/** Similar findings from different agent runs (only groups of 2+ members). Computed, not stored. */
export const FindingGroup = z.object({
  key: z.string(),
  representative_finding_id: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  title: z.string(),
  severity: Severity,
  members: z.array(FindingGroupMember),
});
export type FindingGroup = z.infer<typeof FindingGroup>;

/** One agent's stance on a location. */
export const ConflictTake = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  /** Agent name. */
  persona: z.string(),
  /**
   * Severity if the agent flagged it; 'ignored' = "did not flag" (run done);
   * 'did_not_run' = run failed/cancelled; 'pending' = queued/running.
   */
  verdict: z.union([Severity, z.literal('ignored'), z.literal('did_not_run'), z.literal('pending')]),
  /** The agent's finding title when it flagged the location, '' otherwise. */
  note: z.string(),
});
export type ConflictTake = z.infer<typeof ConflictTake>;

/**
 * A location (a finding group, or a single finding) with one take per agent of
 * the run. `conflict` marks locations where agents disagree. Computed; not stored.
 */
export const Conflict = z.object({
  key: z.string(),
  file: z.string(),
  line: z.number().int(),
  title: z.string(),
  conflict: z.boolean(),
  takes: z.array(ConflictTake),
});
export type Conflict = z.infer<typeof Conflict>;

/** Response of GET /multi-agent-runs/:id (started by POST /pulls/:id/review with `agentIds`). */
export const MultiAgentRun = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int().nullable(),
  pr_title: z.string().nullable(),
  ran_at: z.string(),
  status: MultiAgentRunStatus,
  agent_count: z.number().int(),
  /** True when the repository was not (fully) indexed: the review used the diff only. */
  diff_only: z.boolean(),
  total_duration_ms: z.number().int(),
  total_cost_usd: z.number().nullable(),
  /** Number of duplicate findings folded into groups. */
  duplicates_grouped: z.number().int(),
  columns: z.array(AgentColumn),
  groups: z.array(FindingGroup),
  conflicts: z.array(Conflict),
});
export type MultiAgentRun = z.infer<typeof MultiAgentRun>;

export const MultiAgentRunListItem = z.object({
  id: z.string(),
  ran_at: z.string(),
  status: MultiAgentRunStatus,
  agent_count: z.number().int(),
});
export type MultiAgentRunListItem = z.infer<typeof MultiAgentRunListItem>;

/** Response of GET /pulls/:id/multi-agent-runs (newest first). */
export const MultiAgentRunList = z.object({ runs: z.array(MultiAgentRunListItem) });
export type MultiAgentRunList = z.infer<typeof MultiAgentRunList>;

/** Median duration/cost of an agent's last done runs; nulls = no estimate yet. */
export const AgentEstimate = z.object({
  agent_id: z.string(),
  duration_ms: z.number().nullable(),
  cost_usd: z.number().nullable(),
  sample_size: z.number().int(),
});
export type AgentEstimate = z.infer<typeof AgentEstimate>;

/** Response of GET /multi-agent/estimates. */
export const AgentEstimates = z.object({ estimates: z.array(AgentEstimate) });
export type AgentEstimates = z.infer<typeof AgentEstimates>;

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
