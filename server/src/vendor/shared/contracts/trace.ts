import { z } from 'zod';
import { IntentConfidence, IntentSourceKind, IntentSourceStatus } from './brief.js';
import { Severity } from './findings.js';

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

/** One skill that went into the system message, with its token cost. */
export const SkillUsed = z.object({
  id: z.string(),
  name: z.string(),
  version: z.number().int(),
  tokens: z.number().int(),
});
export type SkillUsed = z.infer<typeof SkillUsed>;

export const PromptAssembly = z.object({
  /** Agent system prompt + injection guard. */
  system: z.string(),
  /** Skills section sent between the agent prompt and the guard; null when none. */
  skills: z.string().nullish(),
  /** Tokens the skills section adds to the prompt. */
  skills_tokens: z.number().int().nullish(),
  /** The enabled, linked skills in prompt order. */
  skills_used: z.array(SkillUsed).nullish(),
  memory: z.string().nullish(),
  specs: z.string().nullish(),
  /** Callers-of-changed-symbols digest (T1.3); null when absent. */
  callers: z.string().nullish(),
  /** Repo skeleton / map (T3); null when absent. Enables per-slot token
      attribution in the run trace. */
  repo_map: z.string().nullish(),
  /** PR author's description/body (truncated); null when absent. */
  pr_description: z.string().nullish(),
  /** `## Derived intent` section (wrapped); null when the review ran without intent. */
  intent: z.string().nullish(),
  user: z.string(),
});
export type PromptAssembly = z.infer<typeof PromptAssembly>;

/** One named part of the intent classifier prompt (sizes only, never text). */
export const IntentPromptPart = z.object({
  name: z.string(),
  chars: z.number().int(),
  tokens_est: z.number().int(),
});
export type IntentPromptPart = z.infer<typeof IntentPromptPart>;

/**
 * Record of one intent-classifier call (stored in `pr_intent.trace`, copied into
 * `RunTrace.intent.call`). No prompt text, no diff content; refs have no query
 * string or fragment.
 */
export const IntentCallTrace = z.object({
  call: z.literal('intent_classifier'),
  provider: z.string(),
  model: z.string(),
  parts: z.array(IntentPromptPart),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  /** Real cost reported by the provider; null when unknown. */
  cost_usd: z.number().nullable(),
  attempts: z.number().int(),
  duration_ms: z.number().int(),
  sources: z.array(
    z.object({ kind: IntentSourceKind, ref: z.string(), status: IntentSourceStatus }),
  ),
  confidence: IntentConfidence,
});
export type IntentCallTrace = z.infer<typeof IntentCallTrace>;

/** A finding removed or collapsed by the scope filter (enough to find it again). */
export const ScopeFilteredFinding = z.object({
  title: z.string(),
  file: z.string(),
  line: z.number().int(),
  severity: Severity,
});
export type ScopeFilteredFinding = z.infer<typeof ScopeFilteredFinding>;

/** Intent used by one review run, and what the scope filter did with it. */
export const RunTraceIntent = z.object({
  derived_at: z.string(),
  head_sha: z.string(),
  model: z.string().nullable(),
  confidence: IntentConfidence,
  stale: z.boolean(),
  /** True when a stored intent was reused instead of derived for this run. */
  reused: z.boolean(),
  call: IntentCallTrace.nullish(),
  scope_filter: z.object({
    /** False when the filter only tagged (intent stale, low confidence or missing). */
    applied: z.boolean(),
    dropped: z.array(ScopeFilteredFinding),
    /** Out-of-scope serious findings folded into the one kept signal (D-B). */
    collapsed: z.array(ScopeFilteredFinding),
  }),
});
export type RunTraceIntent = z.infer<typeof RunTraceIntent>;

export const MemoryPulled = z.object({
  pr: z.number().int().nullish(),
  text: z.string(),
});
export type MemoryPulled = z.infer<typeof MemoryPulled>;

export const RunStats = z.object({
  duration_ms: z.number().int(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  // nullish: traces stored before cost was tracked have no key; null = unknown price.
  cost_usd: z.number().nullish(),
  findings: z.number().int(),
  grounding: z.string(),
});
export type RunStats = z.infer<typeof RunStats>;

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
  log: z.array(RunLogLine),
  /** Intent section; absent on runs without intent and on traces stored before M3. */
  intent: RunTraceIntent.nullish(),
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
  // USD; null = unknown (old run, unknown-price model, failed/cancelled run).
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
