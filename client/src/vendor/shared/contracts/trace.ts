import { z } from 'zod';
import { IntentChangeType, IntentConfidence, IntentSourceKind } from './review-api.js';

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
  /** Rendered derived-intent section (M3); null when no intent was passed. */
  intent: z.string().nullish(),
  /** Tokens of the skills block (one copy); null when no skills were used. */
  skills_tokens: z.number().int().nullish(),
  /** Effective skills injected into this run, in link order. */
  skills_used: z
    .array(z.object({ id: z.string(), name: z.string(), version: z.number().int() }))
    .nullish(),
  user: z.string(),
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
  // USD cost of the run; nullish — traces stored before M1 lack the field.
  cost_usd: z.number().nullish(),
  findings: z.number().int(),
  grounding: z.string(),
});
export type RunStats = z.infer<typeof RunStats>;

/** What the intent step contributed to one run (M3). */
export const RunIntentTrace = z.object({
  status: z.enum(['used', 'absent', 'failed']),
  confidence: IntentConfidence.nullish(),
  change_type: IntentChangeType.nullish(),
  /** True when the run reused a stored classification (no LLM call for it). */
  cached: z.boolean(),
  input_hash: z.string().nullish(),
  provider: z.string().nullish(),
  model: z.string().nullish(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  cost_usd: z.number().nullish(),
  /** Kinds of the sources that were actually fetched/used. */
  sources_used: z.array(IntentSourceKind),
  note: z.string().nullish(),
});
export type RunIntentTrace = z.infer<typeof RunIntentTrace>;

export const SpecReadStatus = z.enum(['read', 'missing', 'no_clone', 'over_budget']);
export type SpecReadStatus = z.infer<typeof SpecReadStatus>;

export const RunSpecRead = z.object({
  path: z.string(),
  source: z.string(),
  tokens: z.number().int().nonnegative(),
  status: SpecReadStatus,
});
export type RunSpecRead = z.infer<typeof RunSpecRead>;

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
  /** Objects since M5; older traces hold plain path strings. */
  specs_read: z.array(z.union([RunSpecRead, z.string()])),
  /** HEAD commit of the clone the documents were read from; absent on older traces. */
  context_commit: z.string().nullish(),
  /** Intent step outcome (M3); absent on traces stored before M3. */
  intent: RunIntentTrace.nullish(),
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
  status: z.string().nullable(), // running | done | failed | cancelled
  error: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  // USD cost; null when unknown or the run did not complete (status != done).
  cost_usd: z.number().nullable(),
  findings_count: z.number().int().nullable(),
  grounding: z.string().nullable(),
  ran_at: z.string().nullable(),
  // Review outcome, denormalized onto the run row at completion (the timeline
  // has no FK to the review). score = the review's 0-100 score; blockers =
  // findings that trip the agent's gate. Null on failed/cancelled runs.
  score: z.number().int().nullable(),
  blockers: z.number().int().nullable(),
});
export type RunSummary = z.infer<typeof RunSummary>;
