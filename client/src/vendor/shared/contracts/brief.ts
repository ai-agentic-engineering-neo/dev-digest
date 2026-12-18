import { z } from 'zod';

/**
 * PR Brief building blocks: Intent, Blast radius, Risks, PR History,
 * Smart Diff. Composed into PrBrief.
 */

// ---- Intent ----
export const Intent = z.object({
  intent: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
});
export type Intent = z.infer<typeof Intent>;

// ---- Blast radius ----
export const ChangedSymbol = z.object({
  name: z.string(),
  file: z.string(),
  kind: z.string(),
});
export type ChangedSymbol = z.infer<typeof ChangedSymbol>;

export const BlastCaller = z.object({
  name: z.string(),
  file: z.string(),
  line: z.number().int(),
});
export type BlastCaller = z.infer<typeof BlastCaller>;

export const DownstreamImpact = z.object({
  symbol: z.string(),
  callers: z.array(BlastCaller),
  endpoints_affected: z.array(z.string()),
  crons_affected: z.array(z.string()),
  /** Distinct callers of this symbol BEFORE the repo-intel per-symbol cap (`callers.length` may be smaller). */
  callers_total: z.number().int(),
});
export type DownstreamImpact = z.infer<typeof DownstreamImpact>;

export const BlastRadius = z.object({
  changed_symbols: z.array(ChangedSymbol),
  downstream: z.array(DownstreamImpact),
  summary: z.string(),
  /** PR files revision (`files_head_sha`) only if it equals the PR `head_sha`; null = unproven. */
  head_sha: z.string().nullable(),
  /** `last_indexed_sha` of the same index snapshot the data was read from; ''/missing → null. */
  index_sha: z.string().nullable(),
  /** ISO time of that index snapshot's state row — informational, not a stale verdict. */
  indexed_at: z.string().nullable(),
  /** true = data incomplete/unavailable; see `reason`. `degraded:false` + empty `downstream` = no callers found. */
  degraded: z.boolean(),
  reason: z
    .enum(['flag_off', 'index_failed', 'index_partial', 'repo_too_large', 'no_data'])
    .nullable(),
  /** Server-computed totals (UI/MCP print these, never recount). `symbols` = impacted symbols (downstream.length). */
  stats: z.object({
    symbols: z.number().int(),
    callers: z.number().int(),
    endpoints: z.number().int(),
    crons: z.number().int(),
  }),
  /** true if any symbol's callers were cut by the repo-intel cap (callers.length < callers_total). */
  truncated: z.boolean(),
});
export type BlastRadius = z.infer<typeof BlastRadius>;

// ---- Risks ----
export const RiskSeverity = z.enum(['high', 'medium', 'low']);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const Risk = z.object({
  kind: z.string(),
  title: z.string(),
  explanation: z.string(),
  severity: RiskSeverity,
  file_refs: z.array(z.string()),
});
export type Risk = z.infer<typeof Risk>;

export const Risks = z.object({
  risks: z.array(Risk),
});
export type Risks = z.infer<typeof Risks>;

// ---- PR History ----
export const PrHistoryItem = z.object({
  pr_number: z.number().int(),
  title: z.string(),
  merged_at: z.string(),
  author: z.string(),
  files_overlap: z.array(z.string()),
  notes: z.string(),
});
export type PrHistoryItem = z.infer<typeof PrHistoryItem>;

export const PrHistory = z.object({
  history: z.array(PrHistoryItem),
});
export type PrHistory = z.infer<typeof PrHistory>;

// ---- Smart Diff ----
/** Classification order: boilerplate → tests → wiring → docs → core; display order: core → tests → wiring → docs → boilerplate. */
export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
export type SmartDiffRole = z.infer<typeof SmartDiffRole>;

export const SmartDiffFile = z.object({
  path: z.string(),
  pseudocode_summary: z.string().nullish(),
  additions: z.number().int(),
  deletions: z.number().int(),
  /** Distinct ascending `start_line`s of open findings from reviews of the same revision (`SmartDiff.head_sha`). */
  finding_lines: z.array(z.number().int()),
});
export type SmartDiffFile = z.infer<typeof SmartDiffFile>;

export const SmartDiffGroup = z.object({
  role: SmartDiffRole,
  files: z.array(SmartDiffFile),
});
export type SmartDiffGroup = z.infer<typeof SmartDiffGroup>;

export const ProposedSplit = z.object({
  name: z.string(),
  files: z.array(z.string()),
});
export type ProposedSplit = z.infer<typeof ProposedSplit>;

export const SmartDiff = z.object({
  /** Revision the classified files belong to; null/absent when it can't be proven (then no inline findings).
   *  Optional to stay compatible with the reference DIFF shape; the server always sends it. */
  head_sha: z.string().nullish(),
  groups: z.array(SmartDiffGroup),
  split_suggestion: z.object({
    too_big: z.boolean(),
    total_lines: z.number().int(),
    proposed_splits: z.array(ProposedSplit),
  }),
});
export type SmartDiff = z.infer<typeof SmartDiff>;

// ---- Composed PR Brief (pr_brief.json) ----
export const PrBrief = z.object({
  intent: Intent,
  blast: BlastRadius,
  risks: Risks,
  history: PrHistory,
});
export type PrBrief = z.infer<typeof PrBrief>;

// ---- PR Risk Brief (Why + Risk Brief) ----
export const BriefRiskKind = z.enum([
  'security',
  'auth',
  'data',
  'dependency',
  'performance',
  'api',
  'config',
  'other',
]);
export type BriefRiskKind = z.infer<typeof BriefRiskKind>;

export const BriefSourceKind = z.enum([
  'pr_metadata',
  'diff',
  'intent',
  'blast_radius',
  'findings',
  'linked_issues',
  'description',
  'project_context',
]);
export type BriefSourceKind = z.infer<typeof BriefSourceKind>;

export const BriefSourceStatus = z.enum([
  'used',
  'missing',
  'stale',
  'degraded',
  'truncated',
  'skipped',
]);
export type BriefSourceStatus = z.infer<typeof BriefSourceStatus>;

export const BriefSourceReason = z.enum([
  'none_linked',
  'intent_missing',
  'intent_stale',
  'files_revision_unproven',
  'flag_off',
  'index_failed',
  'index_partial',
  'repo_too_large',
  'no_data',
  'no_review_for_head',
  'shed_for_budget',
  'empty',
  'not_enabled',
]);
export type BriefSourceReason = z.infer<typeof BriefSourceReason>;

export const BriefSource = z.object({
  kind: BriefSourceKind,
  status: BriefSourceStatus,
  reason: BriefSourceReason.nullable(),
});
export type BriefSource = z.infer<typeof BriefSource>;

export const BriefFileRef = z.object({
  path: z.string(),
  start_line: z.number().int().nullable(),
  end_line: z.number().int().nullable(),
  location: z.enum(['diff', 'outside_diff']),
  sha: z.string().nullable(),
});
export type BriefFileRef = z.infer<typeof BriefFileRef>;

export const BriefRisk = z.object({
  title: z.string(),
  severity: RiskSeverity,
  kind: BriefRiskKind,
  basis: z.enum(['finding', 'inferred', 'signal']),
  explanation: z.string().nullable(),
  refs: z.array(BriefFileRef).min(1).max(3),
  evidence: z.array(z.string()).max(5),
});
export type BriefRisk = z.infer<typeof BriefRisk>;

export const BriefFocusItem = z.object({
  ref: BriefFileRef,
  reason: z.string().nullable(),
  basis: z.enum(['model', 'finding', 'core_change']),
});
export type BriefFocusItem = z.infer<typeof BriefFocusItem>;

export const BriefErrorCode = z.enum([
  'llm_schema',
  'llm_timeout',
  'llm_error',
  'no_llm_key',
  'input_too_large',
  'brief_too_large',
  'revision_changed',
  'pr_not_found',
  'internal',
  'interrupted',
  'enqueue_failed',
]);
export type BriefErrorCode = z.infer<typeof BriefErrorCode>;

export const BriefCoverage = z.object({
  llm: z.enum(['ok', 'failed']),
  error: BriefErrorCode.nullable(),
  input_tokens_estimated: z.number().int().nullable(),
  shed: z.object({
    project_context: z.number().int(),
    description: z.number().int(),
    issues: z.number().int(),
    callers: z.number().int(),
    symbols: z.number().int(),
    files: z.number().int(),
    hunks: z.number().int(),
    findings: z.number().int(),
  }),
  dropped: z.object({
    risks: z.number().int(),
    focus: z.number().int(),
    text: z.number().int(),
    paths: z.number().int(),
  }),
  adjusted: z.object({
    severity: z.number().int(),
  }),
  trimmed: z.object({
    refs: z.number().int(),
    explanations: z.number().int(),
    reasons: z.number().int(),
    focus: z.number().int(),
    risks: z.number().int(),
  }),
  files_without_patch: z.number().int(),
  redactions: z.object({
    input: z.record(z.string(), z.number().int()),
    output: z.record(z.string(), z.number().int()),
  }),
});
export type BriefCoverage = z.infer<typeof BriefCoverage>;

export const PrRiskBrief = z.object({
  schema_version: z.number().int(),
  head_sha: z.string(),
  files_head_sha: z.string().nullable(),
  summary: z.string().nullable(),
  risks: z.array(BriefRisk).max(6),
  review_focus: z.array(BriefFocusItem).max(8),
  sources: z.array(BriefSource),
  coverage: BriefCoverage,
  generated_at: z.string(),
  provider: z.string(),
  model: z.string(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
});
export type PrRiskBrief = z.infer<typeof PrRiskBrief>;

export const BriefGeneration = z.object({
  generation_id: z.string(),
  status: z.enum(['queued', 'running', 'succeeded', 'failed']),
  error: BriefErrorCode.nullable(),
  requested_at: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
});
export type BriefGeneration = z.infer<typeof BriefGeneration>;

export const BriefStaleReason = z.enum(['head_changed', 'inputs_changed']);
export type BriefStaleReason = z.infer<typeof BriefStaleReason>;

export const PrBriefState = z.object({
  brief: PrRiskBrief.nullable(),
  latest_generation: BriefGeneration.nullable(),
  stale: z.boolean(),
  stale_reasons: z.array(BriefStaleReason),
  pr_head_sha: z.string(),
});
export type PrBriefState = z.infer<typeof PrBriefState>;

export const BriefGenerateAccepted = z.object({
  generation_id: z.string(),
  status: z.enum(['queued', 'running', 'succeeded', 'failed']),
});
export type BriefGenerateAccepted = z.infer<typeof BriefGenerateAccepted>;
