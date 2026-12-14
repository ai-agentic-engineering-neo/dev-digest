import { z } from 'zod';
import { Severity } from './findings.js';
import { Provider } from './knowledge.js';

/**
 * Eval pipeline contracts (L06): eval cases, runs, metrics, dashboard.
 * Byte-identical in server/ and client/ vendor copies.
 */

// ---- Expectations ----
export const EvalExpectationKind = z.enum(['must_find', 'must_not_flag']);
export type EvalExpectationKind = z.infer<typeof EvalExpectationKind>;

export const EvalRangeExpectation = z
  .object({
    kind: EvalExpectationKind,
    file: z.string().min(1),
    start_line: z.number().int().min(1),
    end_line: z.number().int().min(1),
    severity: Severity.nullish(),
    category: z.string().nullish(),
    title: z.string().nullish(),
  })
  .refine((v) => v.start_line <= v.end_line, {
    message: 'start_line must be <= end_line',
    path: ['start_line'],
  });
export type EvalRangeExpectation = z.infer<typeof EvalRangeExpectation>;

/** "Expect no findings" for the whole diff. */
export const EvalWholeDiffExpectation = z.object({
  kind: z.literal('must_not_flag'),
  scope: z.literal('whole_diff'),
});
export type EvalWholeDiffExpectation = z.infer<typeof EvalWholeDiffExpectation>;

export const EvalExpectation = z.union([EvalRangeExpectation, EvalWholeDiffExpectation]);
export type EvalExpectation = z.infer<typeof EvalExpectation>;

export const EvalExpectations = z.array(EvalExpectation).min(1);
export type EvalExpectations = z.infer<typeof EvalExpectations>;

// ---- Cases ----
export const EvalCaseStatus = z.enum(['draft', 'confirmed']);
export type EvalCaseStatus = z.infer<typeof EvalCaseStatus>;

export const EvalPrMeta = z.object({
  title: z.string(),
  description: z.string().nullable(),
});
export type EvalPrMeta = z.infer<typeof EvalPrMeta>;

export const EvalResultStatus = z.enum(['passed', 'failed', 'errored']);
export type EvalResultStatus = z.infer<typeof EvalResultStatus>;

export const EvalCaseLastResult = z.object({
  run_id: z.string().uuid(),
  status: EvalResultStatus,
  trials_passed: z.number().int(),
  trials_total: z.number().int(),
  expected_count: z.number().int(),
  found_count: z.number().int(),
});
export type EvalCaseLastResult = z.infer<typeof EvalCaseLastResult>;

export const EvalCase = z.object({
  id: z.string().uuid(),
  agent_id: z.string().uuid().nullable(),
  skill_id: z.string().uuid().nullable(),
  name: z.string(),
  status: EvalCaseStatus,
  input_diff: z.string(),
  input_files: z.array(z.string()),
  pr_meta: EvalPrMeta,
  expectations: EvalExpectations,
  source_finding_id: z.string().uuid().nullable(),
  notes: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  last_result: EvalCaseLastResult.nullable(),
});
export type EvalCase = z.infer<typeof EvalCase>;

export const EvalCaseInput = z.object({
  name: z.string().trim().min(1).max(120),
  input_diff: z.string().min(1),
  pr_meta: EvalPrMeta,
  expectations: EvalExpectations,
  notes: z.string().nullish(),
  source_finding_id: z.string().uuid().optional(),
});
export type EvalCaseInput = z.infer<typeof EvalCaseInput>;

export const EvalCasePatch = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    input_diff: z.string().min(1).optional(),
    pr_meta: EvalPrMeta.optional(),
    expectations: EvalExpectations.optional(),
    notes: z.string().nullish(),
    source_finding_id: z.string().uuid().optional(),
    status: z.literal('confirmed').optional(),
  })
  .strict();
export type EvalCasePatch = z.infer<typeof EvalCasePatch>;

export const EvalCasePreviewQuery = z.object({
  scope: z.enum(['pr', 'file']).default('pr'),
});
export type EvalCasePreviewQuery = z.infer<typeof EvalCasePreviewQuery>;
export type EvalCasePreviewQueryInput = z.input<typeof EvalCasePreviewQuery>;

export const EvalCasePreview = z.object({
  agent_id: z.string().uuid(),
  agent_name: z.string(),
  source_finding_id: z.string().uuid(),
  status: EvalCaseStatus,
  suggested_name: z.string(),
  input_diff: z.string(),
  input_files: z.array(z.string()),
  pr_meta: EvalPrMeta,
  expectations: EvalExpectations,
  changed_lines: z.number().int(),
  too_large: z.boolean(),
});
export type EvalCasePreview = z.infer<typeof EvalCasePreview>;

export const FindingEvalLinks = z.object({
  links: z.array(z.object({ finding_id: z.string().uuid(), case_id: z.string().uuid() })),
});
export type FindingEvalLinks = z.infer<typeof FindingEvalLinks>;

// ---- Runs ----
export const EvalRunStatus = z.enum(['running', 'succeeded', 'partial', 'failed', 'cancelled']);
export type EvalRunStatus = z.infer<typeof EvalRunStatus>;

export const EvalRunReason = z
  .enum(['missing_api_key', 'interrupted', 'all_errored', 'cancelled_by_user'])
  .nullable();
export type EvalRunReason = z.infer<typeof EvalRunReason>;

export const EvalMetrics = z.object({
  recall: z.number().min(0).max(1).nullable(),
  precision: z.number().min(0).max(1).nullable(),
  grounding_pass_rate: z.number().min(0).max(1).nullable(),
  cases_passed: z.number().int(),
  cases_scored: z.number().int(),
  invalid_citations: z.number().int(),
  unlabelled_findings: z.number().int(),
});
export type EvalMetrics = z.infer<typeof EvalMetrics>;

export const EvalSkillRef = z.object({
  id: z.string(),
  name: z.string(),
  version: z.number().int(),
});
export type EvalSkillRef = z.infer<typeof EvalSkillRef>;

export const EvalRunSummary = z.object({
  id: z.string().uuid(),
  agent_id: z.string().uuid(),
  agent_name: z.string(),
  status: EvalRunStatus,
  reason: EvalRunReason,
  started_at: z.string(),
  finished_at: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  agent_version: z.number().int(),
  provider: Provider,
  model: z.string(),
  strategy: z.string(),
  skills: z.array(EvalSkillRef),
  dataset_version: z.number().int(),
  case_count: z.number().int(),
  trials: z.number().int(),
  progress: z.object({ completed: z.number().int(), total: z.number().int() }),
  metrics: EvalMetrics.nullable(),
  cost_usd: z.number().nullable(),
  cost_partial: z.boolean(),
});
export type EvalRunSummary = z.infer<typeof EvalRunSummary>;

export const EvalCaseResult = z.object({
  case_id: z.string(),
  case_name: z.string(),
  status: EvalResultStatus,
  trials_passed: z.number().int(),
  trials_total: z.number().int(),
  errors: z.array(z.string()),
  expected_count: z.number().int(),
  found_count: z.number().int(),
  findings: z.array(
    z.object({
      file: z.string(),
      start_line: z.number().int(),
      end_line: z.number().int(),
      severity: Severity,
      category: z.string(),
      title: z.string(),
    }),
  ),
});
export type EvalCaseResult = z.infer<typeof EvalCaseResult>;

export const EvalRunDetail = EvalRunSummary.extend({
  system_prompt: z.string(),
  results: z.array(EvalCaseResult),
});
export type EvalRunDetail = z.infer<typeof EvalRunDetail>;

export const EvalRunStartInput = z.object({
  trials: z.number().int().min(1).max(5).default(1),
});
export type EvalRunStartInput = z.infer<typeof EvalRunStartInput>;
/** Caller-facing input type — `.default()` fields stay optional. */
export type EvalRunStartInputType = z.input<typeof EvalRunStartInput>;

export const EvalRunStarted = z.object({
  run_id: z.string().uuid(),
  status: z.literal('running'),
});
export type EvalRunStarted = z.infer<typeof EvalRunStarted>;

export const EvalRunAllResult = z.object({
  started: z.array(z.object({ agent_id: z.string().uuid(), run_id: z.string().uuid() })),
  skipped: z.array(
    z.object({
      agent_id: z.string().uuid(),
      reason: z.enum(['no_eval_cases', 'eval_run_in_progress']),
    }),
  ),
});
export type EvalRunAllResult = z.infer<typeof EvalRunAllResult>;

export const EvalRunListQuery = z.object({
  since: z.string().datetime().optional(),
  cursor: z.string().optional(),
});
export type EvalRunListQuery = z.infer<typeof EvalRunListQuery>;

export const EvalTrendPoint = z.object({
  run_id: z.string().uuid(),
  ran_at: z.string(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
  cases_passed: z.number().int(),
  cases_scored: z.number().int(),
  model: z.string(),
  agent_version: z.number().int(),
  dataset_version: z.number().int(),
  skills: z.array(EvalSkillRef),
  cost_usd: z.number().nullable(),
  trials: z.number().int(),
});
export type EvalTrendPoint = z.infer<typeof EvalTrendPoint>;

export const EvalRunPage = z.object({
  runs: z.array(EvalRunSummary).max(20),
  next_cursor: z.string().nullable(),
  trend: z.array(EvalTrendPoint),
});
export type EvalRunPage = z.infer<typeof EvalRunPage>;

export const EvalCompareQuery = z.object({
  a: z.string().uuid(),
  b: z.string().uuid(),
});
export type EvalCompareQuery = z.infer<typeof EvalCompareQuery>;

const EvalRunHeader = EvalRunSummary;

export const EvalCompare = z.object({
  a: EvalRunHeader,
  b: EvalRunHeader,
  delta: z.object({
    recall: z.number().nullable(),
    precision: z.number().nullable(),
    grounding_pass_rate: z.number().nullable(),
    cost_usd: z.number().nullable(),
  }),
  same_dataset: z.boolean(),
});
export type EvalCompare = z.infer<typeof EvalCompare>;

export const EvalDashboard = z.object({
  agents: z.array(
    z.object({
      agent_id: z.string().uuid(),
      name: z.string(),
      provider: Provider,
      model: z.string(),
      enabled: z.boolean(),
      running_run_id: z.string().uuid().nullable(),
      latest: EvalRunSummary.nullable(),
      sparkline: z.array(
        z.object({
          recall: z.number().nullable(),
          precision: z.number().nullable(),
          grounding_pass_rate: z.number().nullable(),
        }),
      ),
    }),
  ),
  recent_runs: z.array(EvalRunSummary).max(20),
});
export type EvalDashboard = z.infer<typeof EvalDashboard>;

// ---- Promote a run's system prompt ----
export const EvalPromoteBody = z
  .object({ expected_agent_version: z.number().int().positive() })
  .strict();
export type EvalPromoteBody = z.infer<typeof EvalPromoteBody>;

export const EvalPromoteResult = z.object({
  agent_id: z.string().uuid(),
  agent_version_before: z.number().int(),
  agent_version_after: z.number().int(),
  restored_from_version: z.number().int(),
});
export type EvalPromoteResult = z.infer<typeof EvalPromoteResult>;

// ---- Skill evals: shared case files, import, runs ----
export const EVAL_CASE_FILE_SCHEMA_VERSION = 1;
export const EVAL_IMPORT_MAX_BYTES = 1_000_000;
export const EVAL_IMPORT_MAX_CASES = 50;

/** One case in a shared `*.case.json` file. Unknown keys are stripped. */
export const EvalCaseFile = z.object({
  schema_version: z.literal(1),
  name: z.string().trim().min(1).max(120),
  pr_meta: EvalPrMeta,
  diff: z.string().min(1),
  expectations: EvalExpectations,
  notes: z.string().nullish(),
  practices: z.array(z.string().min(1)).optional(),
  threshold: z.number().min(0).max(1).optional(),
});
export type EvalCaseFile = z.infer<typeof EvalCaseFile>;

export const SkillEvalImportBody = z.object({
  files: z
    .array(z.object({ name: z.string().min(1).max(255), content: z.string() }))
    .min(1)
    .max(50),
  /** Case names to replace; ignored by preview. */
  replace: z.array(z.string()).default([]),
});
export type SkillEvalImportBody = z.infer<typeof SkillEvalImportBody>;
export type SkillEvalImportBodyInput = z.input<typeof SkillEvalImportBody>;

export const SkillEvalImportItem = z.object({
  file: z.string(),
  index: z.number().int(),
  name: z.string().nullable(),
  status: z.enum(['new', 'same', 'changed', 'invalid']),
  field: z.string().nullable(),
  reason: z.string().nullable(),
});
export type SkillEvalImportItem = z.infer<typeof SkillEvalImportItem>;

export const SkillEvalImportPreview = z.object({ items: z.array(SkillEvalImportItem) });
export type SkillEvalImportPreview = z.infer<typeof SkillEvalImportPreview>;

export const SkillEvalImportResult = z.object({
  saved: z.number().int(),
  replaced: z.number().int(),
  skipped: z.number().int(),
  invalid: z.number().int(),
  dataset_version: z.number().int(),
});
export type SkillEvalImportResult = z.infer<typeof SkillEvalImportResult>;

/** Carried in the 422 error `details.reason` (+ `details.file`). */
export const SkillEvalImportRejectReason = z.enum([
  'invalid_json',
  'unknown_schema_version',
  'too_large',
  'too_many_cases',
]);
export type SkillEvalImportRejectReason = z.infer<typeof SkillEvalImportRejectReason>;

export const SkillEvalRunStartInput = z.object({
  host_agent_id: z.string().uuid(),
  trials: z.number().int().min(1).max(5).default(1),
});
export type SkillEvalRunStartInput = z.infer<typeof SkillEvalRunStartInput>;
export type SkillEvalRunStartInputType = z.input<typeof SkillEvalRunStartInput>;

/** `agent_*` fields are the frozen host. */
export const SkillEvalRunSummary = EvalRunSummary.extend({
  skill: EvalSkillRef,
  host_deleted: z.boolean(),
});
export type SkillEvalRunSummary = z.infer<typeof SkillEvalRunSummary>;

export const SkillEvalOverview = z.object({
  skill_id: z.string().uuid(),
  dataset_version: z.number().int(),
  latest: SkillEvalRunSummary.nullable(),
  previous: SkillEvalRunSummary.nullable(),
  running: SkillEvalRunSummary.nullable(),
  recent_runs: z.array(SkillEvalRunSummary).max(10),
  linked_agent_ids: z.array(z.string().uuid()),
  default_host_agent_id: z.string().uuid().nullable(),
});
export type SkillEvalOverview = z.infer<typeof SkillEvalOverview>;
