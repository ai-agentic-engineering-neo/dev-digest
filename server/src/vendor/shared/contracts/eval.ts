import { z } from 'zod';
import { Severity, Finding } from './findings.js';
import { Provider, ReviewStrategy } from './knowledge.js';

/**
 * M6 — Eval pipeline contracts (SPEC-04). A regression set for a reviewer agent:
 * cases (frozen diff + expectations), runs over a frozen snapshot, metrics
 * computed in code, history / trend / alert / dashboard shapes.
 *
 * Response shapes carry no `.default()` (it makes fields required in z.infer).
 */

export const EvalCaseKind = z.enum(['must_find', 'must_not_flag']);
export type EvalCaseKind = z.infer<typeof EvalCaseKind>;

export const EvalCaseStatus = z.enum(['draft', 'active']);
export type EvalCaseStatus = z.infer<typeof EvalCaseStatus>;

export const EvalRunScope = z.enum(['suite', 'case', 'sensitivity']);
export type EvalRunScope = z.infer<typeof EvalRunScope>;

export const EvalRunStatus = z.enum(['running', 'done', 'failed']);
export type EvalRunStatus = z.infer<typeof EvalRunStatus>;

export const EvalCaseResultStatus = z.enum(['pending', 'pass', 'fail', 'error']);
export type EvalCaseResultStatus = z.infer<typeof EvalCaseResultStatus>;

export const EvalExpectation = z
  .object({
    file: z.string().min(1),
    start_line: z.number().int().min(1),
    end_line: z.number().int().min(1).optional(),
    severity: Severity.optional(),
    category: z.string().optional(),
    title: z.string().optional(),
  })
  .refine((e) => e.end_line === undefined || e.end_line >= e.start_line, {
    message: 'end_line must be ≥ start_line',
    path: ['end_line'],
  });
export type EvalExpectation = z.infer<typeof EvalExpectation>;

export const EvalExpectations = z.array(EvalExpectation).min(1).max(20);
export type EvalExpectations = z.infer<typeof EvalExpectations>;

export const EvalCaseMeta = z.object({ title: z.string(), body: z.string() });
export type EvalCaseMeta = z.infer<typeof EvalCaseMeta>;

/** POST body: create a case. */
export const EvalCaseInput = z.object({
  name: z.string().min(1).max(200),
  kind: EvalCaseKind,
  status: EvalCaseStatus.optional(),
  input_diff: z.string(),
  input_meta: EvalCaseMeta,
  expected_output: EvalExpectations,
  notes: z.string().max(5000).nullish(),
  source_finding_id: z.string().uuid().nullish(),
});
export type EvalCaseInput = z.infer<typeof EvalCaseInput>;

/** PATCH body: any editable field. */
export const EvalCasePatch = z.object({
  name: z.string().min(1).max(200).optional(),
  kind: EvalCaseKind.optional(),
  status: EvalCaseStatus.optional(),
  input_diff: z.string().optional(),
  input_meta: EvalCaseMeta.optional(),
  expected_output: EvalExpectations.optional(),
  notes: z.string().max(5000).nullish(),
});
export type EvalCasePatch = z.infer<typeof EvalCasePatch>;

/** An unsaved draft built from a triaged finding. */
export const EvalCaseDraft = z.object({
  name: z.string().min(1).max(200),
  kind: EvalCaseKind,
  status: EvalCaseStatus,
  input_diff: z.string(),
  input_meta: EvalCaseMeta,
  expected_output: EvalExpectations,
  notes: z.string().max(5000).nullish(),
  source_finding_id: z.string().uuid().nullish(),
  owner_id: z.string(),
});
export type EvalCaseDraft = z.infer<typeof EvalCaseDraft>;

export const EvalCaseLastResult = z.object({
  run_id: z.string(),
  run_scope: EvalRunScope,
  status: EvalCaseResultStatus.exclude(['pending']),
  expected_count: z.number().int(),
  predicted_count: z.number().int(),
  ran_at: z.string(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
});
export type EvalCaseLastResult = z.infer<typeof EvalCaseLastResult>;

export const EvalCase = z.object({
  id: z.string(),
  owner_id: z.string(),
  name: z.string(),
  kind: EvalCaseKind,
  status: EvalCaseStatus,
  version: z.number().int(),
  input_diff: z.string(),
  input_meta: EvalCaseMeta,
  expected_output: z.array(EvalExpectation),
  notes: z.string().nullable(),
  source_finding_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  last_result: EvalCaseLastResult.nullable(),
});
export type EvalCase = z.infer<typeof EvalCase>;

export const EvalMetrics = z.object({
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
  invalid_citations: z.number().int(),
  unlabeled_count: z.number().int(),
  cases_passed: z.number().int(),
  cases_scored: z.number().int(),
  cases_errored: z.number().int(),
});
export type EvalMetrics = z.infer<typeof EvalMetrics>;

/** The fields `formatSkills` reads, plus identity. */
export const EvalSnapshotSkill = z.object({
  id: z.string(),
  name: z.string(),
  version: z.number().int(),
  body: z.string(),
  type: z.string().nullish(),
  description: z.string().nullish(),
});
export type EvalSnapshotSkill = z.infer<typeof EvalSnapshotSkill>;

export const EvalConfigSnapshot = z.object({
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  strategy: ReviewStrategy,
  skills: z.array(EvalSnapshotSkill),
});
export type EvalConfigSnapshot = z.infer<typeof EvalConfigSnapshot>;

export const EvalRunSummary = z.object({
  id: z.string(),
  agent_id: z.string(),
  agent_name: z.string().nullish(),
  scope: EvalRunScope,
  label: z.string().nullable(),
  status: EvalRunStatus,
  error: z.string().nullable(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
  provider: Provider,
  model: z.string(),
  agent_version: z.number().int(),
  dataset_version: z.string(),
  case_count: z.number().int(),
  metrics: EvalMetrics.nullable(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
});
export type EvalRunSummary = z.infer<typeof EvalRunSummary>;

export const EvalDroppedFinding = z.object({ finding: Finding, reason: z.string() });
export type EvalDroppedFinding = z.infer<typeof EvalDroppedFinding>;

export const EvalCaseResult = z.object({
  case_id: z.string(),
  position: z.number().int(),
  name: z.string(),
  kind: EvalCaseKind,
  version: z.number().int(),
  expectations: z.array(EvalExpectation),
  status: EvalCaseResultStatus,
  error: z.string().nullable(),
  predictions: z.array(Finding),
  dropped: z.array(EvalDroppedFinding),
  /** Indexes of matched `must_find` expectations, or of `must_not_flag` ranges hit. */
  matched: z.array(z.number().int()),
  expected_count: z.number().int(),
  predicted_count: z.number().int(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
});
export type EvalCaseResult = z.infer<typeof EvalCaseResult>;

export const EvalRunDetail = EvalRunSummary.extend({
  config: EvalConfigSnapshot,
  cases: z.array(EvalCaseResult),
});
export type EvalRunDetail = z.infer<typeof EvalRunDetail>;

export const EvalSkipReason = z.enum([
  'no_eval_cases',
  'eval_run_in_progress',
  'not_configured',
  'too_many_eval_cases',
]);
export type EvalSkipReason = z.infer<typeof EvalSkipReason>;

export const EvalRunAllResult = z.object({
  started: z.array(EvalRunSummary),
  skipped: z.array(
    z.object({ agent_id: z.string(), agent_name: z.string(), reason: EvalSkipReason }),
  ),
});
export type EvalRunAllResult = z.infer<typeof EvalRunAllResult>;

export const EvalTrendPoint = z.object({
  run_id: z.string(),
  started_at: z.string(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
});
export type EvalTrendPoint = z.infer<typeof EvalTrendPoint>;

/** latest − previous, as fractions. */
export const EvalMetricDeltas = z.object({
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
  invalid_citations: z.number().int().nullable(),
  cases_passed: z.number().int().nullable(),
});
export type EvalMetricDeltas = z.infer<typeof EvalMetricDeltas>;

export const EvalAlertMetric = z.enum(['recall', 'precision', 'grounding_pass_rate']);
export type EvalAlertMetric = z.infer<typeof EvalAlertMetric>;

export const EvalAlert = z.object({
  metric: EvalAlertMetric,
  drop_points: z.number(),
  agent_version: z.number().int(),
});
export type EvalAlert = z.infer<typeof EvalAlert>;

export const EvalDays = z.enum(['7', '30', '90']);
export type EvalDays = z.infer<typeof EvalDays>;

export const EvalSummaryQuery = z.object({ days: EvalDays.optional() });
export type EvalSummaryQuery = z.infer<typeof EvalSummaryQuery>;

export const EvalAgentSummary = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    provider: z.string(),
    model: z.string(),
    version: z.number().int(),
  }),
  days: z.number().int(),
  active_case_count: z.number().int(),
  latest: EvalRunSummary.nullable(),
  previous: EvalRunSummary.nullable(),
  deltas: EvalMetricDeltas.nullable(),
  trend: z.array(EvalTrendPoint),
  runs: z.array(EvalRunSummary),
  alert: EvalAlert.nullable(),
});
export type EvalAgentSummary = z.infer<typeof EvalAgentSummary>;

export const EvalDashboardRow = z.object({
  agent_id: z.string(),
  name: z.string(),
  provider: z.string(),
  model: z.string(),
  enabled: z.boolean(),
  active_case_count: z.number().int(),
  latest: EvalRunSummary.nullable(),
  sparkline: z.array(z.number()),
});
export type EvalDashboardRow = z.infer<typeof EvalDashboardRow>;

export const EvalDashboard = z.object({
  agents: z.array(EvalDashboardRow),
  recent_runs: z.array(EvalRunSummary),
});
export type EvalDashboard = z.infer<typeof EvalDashboard>;
