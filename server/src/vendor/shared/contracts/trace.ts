import { z } from 'zod';
import { FindingRecord } from './review-api.js';

/**
 * Run trace. The ENTIRE trace of one run is persisted as a SINGLE
 * jsonb document in `run_traces` (not per-row). Live events stream via SSE
 * during the run; the full log is written once on completion.
 */

export const RunEventKind = z.enum(['info', 'tool', 'result', 'error']);
export type RunEventKind = z.infer<typeof RunEventKind>;

/** A single live-log line. `t` = elapsed timestamp string (e.g. "00.31"). */
export const RunLogLine = z.object({
  t: z.string(),
  kind: RunEventKind,
  msg: z.string(),
});
export type RunLogLine = z.infer<typeof RunLogLine>;

/** SSE payload streamed on `/runs/:id/events`. */
export const RunEvent = z.object({
  runId: z.string(),
  seq: z.number().int(),
  kind: RunEventKind,
  msg: z.string(),
  t: z.string(),
  data: z.unknown().optional(),
});
export type RunEvent = z.infer<typeof RunEvent>;

export const ToolCall = z.object({
  tool: z.string(),
  args: z.string(),
  meta: z.string().nullish(),
  ms: z.number().int(),
});
export type ToolCall = z.infer<typeof ToolCall>;

export const PromptAssembly = z.object({
  system: z.string(),
  skills: z.string().nullish(),
  memory: z.string().nullish(),
  specs: z.string().nullish(),
  /** Callers-of-changed-symbols digest (T1.3); null when absent. */
  callers: z.string().nullish(),
  /** Repo skeleton / map (T3); null when absent. Enables per-slot token
      attribution in the run trace. */
  repo_map: z.string().nullish(),
  /** PR author's description/body (truncated); null when absent. */
  pr_description: z.string().nullish(),
  /** Derived PR intent as injected (truncated); null/absent when none. */
  intent: z.string().nullish(),
  user: z.string(),
  /** Tokens per prompt section (tiktoken estimate); absent on older traces. */
  prompt_tokens: z.record(z.string(), z.number().int()).optional(),
});
export type PromptAssembly = z.infer<typeof PromptAssembly>;

export const MemoryPulled = z.object({
  pr: z.number().int().nullish(),
  text: z.string(),
});
export type MemoryPulled = z.infer<typeof MemoryPulled>;

export const RunStats = z.object({
  duration_ms: z.number().int(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  // USD cost of the run; nullish so traces persisted before this field still parse.
  cost_usd: z.number().nullish(),
  findings: z.number().int(),
  grounding: z.string(),
});
export type RunStats = z.infer<typeof RunStats>;

export const ProjectContextDocStatus = z.enum(['injected', 'truncated', 'missing', 'skipped_budget', 'empty']);
export type ProjectContextDocStatus = z.infer<typeof ProjectContextDocStatus>;

export const ProjectContextTraceDoc = z.object({
  path: z.string(),
  source: z.object({ kind: z.enum(['agent', 'skill']), name: z.string() }),
  tokens: z.number().int(),
  status: ProjectContextDocStatus,
});
export type ProjectContextTraceDoc = z.infer<typeof ProjectContextTraceDoc>;

/** Project Context attached to a run. `tokens` = sum over injected + truncated docs. */
export const ProjectContextTrace = z.object({
  tokens: z.number().int(),
  clone_sha: z.string().nullable(),
  docs: z.array(ProjectContextTraceDoc),
});
export type ProjectContextTrace = z.infer<typeof ProjectContextTrace>;

export const AgentRunStatus = z.enum(['queued', 'running', 'done', 'failed', 'cancelled']);
export type AgentRunStatus = z.infer<typeof AgentRunStatus>;

/** One finding the model proposed, and what the grounding gate did with it. */
export const GroundingDecision = z.object({
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  status: z.enum(['kept', 'dropped']),
  /** Gate's reason for a dropped finding; null when kept. */
  reason: z.string().nullable(),
});
export type GroundingDecision = z.infer<typeof GroundingDecision>;

/** Grounding-gate outcome of a run. `reached: false` = ended before the gate. */
export const GroundingGate = z.object({
  reached: z.boolean(),
  decisions: z.array(GroundingDecision),
});
export type GroundingGate = z.infer<typeof GroundingGate>;

/** The single-document trace stored in `run_traces.trace`. */
export const RunTrace = z.object({
  config: z.object({
    agent: z.string(),
    version: z.string().nullish(),
    provider: z.string().nullish(),
    model: z.string(),
    pr: z.number().int().nullish(),
    source: z.enum(['local', 'ci']).default('local'),
  }),
  stats: RunStats,
  prompt_assembly: PromptAssembly,
  tool_calls: z.array(ToolCall),
  raw_output: z.string(),
  memory_pulled: z.array(MemoryPulled),
  specs_read: z.array(z.string()),
  project_context: ProjectContextTrace.optional(),
  /** Absent on traces stored before the gate was recorded ("not recorded"). */
  grounding_gate: GroundingGate.optional(),
  log: z.array(RunLogLine),
});
export type RunTrace = z.infer<typeof RunTrace>;

/**
 * One row of a PR's run history (every agent_runs row, any status). Surfaced on
 * the PR page so runs — including FAILED ones with their error — survive reload.
 */
export const RunSummary = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  status: z.string().nullable(), // queued | running | done | failed | cancelled
  error: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  findings_count: z.number().int().nullable(),
  grounding: z.string().nullable(),
  ran_at: z.string().nullable(),
  // Review outcome, denormalized onto the run row at completion (the timeline
  // has no FK to the review). score = the review's 0-100 score; blockers =
  // findings that trip the agent's gate. Null on failed/cancelled runs.
  score: z.number().int().nullable(),
  blockers: z.number().int().nullable(),
  started_at: z.string().nullish(),
  finished_at: z.string().nullish(),
});
export type RunSummary = z.infer<typeof RunSummary>;

/**
 * Response of `GET /runs/:id`: one run plus the review it produced.
 * `review` is null unless the run finished with status `done`.
 */
export const RunDetail = RunSummary.extend({
  pr_id: z.string(),
  review: z
    .object({
      verdict: z.string().nullable(),
      summary: z.string().nullable(),
      score: z.number().int().nullable(),
      findings: z.array(FindingRecord),
    })
    .nullable(),
});
export type RunDetail = z.infer<typeof RunDetail>;
