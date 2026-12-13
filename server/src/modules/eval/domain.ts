import type {
  EvalAlert,
  EvalAlertMetric,
  EvalCaseDraft,
  EvalCaseInput,
  EvalCaseKind,
  EvalCaseStatus,
  EvalExpectation,
  EvalMetricDeltas,
  EvalMetrics,
  EvalRunSummary,
  EvalSkipReason,
  EvalTrendPoint,
  Finding,
  FindingRecord,
  UnifiedDiff,
} from '@devdigest/shared';
import { ALERT_DROP_POINTS, MAX_CASE_DIFF_CHARS, MAX_SUITE_CASES, SPARKLINE_POINTS } from './constants.js';

/**
 * Eval rules: matching, scoring, validation and the run-level numbers. Pure
 * functions: the diff parser is an argument, the clock is the caller's.
 */

// ---- matching ----------------------------------------------------------------

/** A file and an inclusive line range; `end_line` defaults to `start_line`. */
export interface Range {
  file: string;
  start_line: number;
  end_line?: number;
}

/** An expectation with its end line filled in. */
export function normalizeExpectation<T extends Range>(e: T): T & { end_line: number } {
  return { ...e, end_line: e.end_line ?? e.start_line };
}

/** Same path and `max(a.start, b.start) <= min(a.end, b.end)`. */
export function overlaps(a: Range, b: Range): boolean {
  if (a.file !== b.file) return false;
  const aEnd = a.end_line ?? a.start_line;
  const bEnd = b.end_line ?? b.start_line;
  return Math.max(a.start_line, b.start_line) <= Math.min(aEnd, bEnd);
}

// ---- case validation ----------------------------------------------------------

export interface CaseValidationError {
  code: 'invalid_diff' | 'case_diff_too_large' | 'expectation_not_in_diff';
  index?: number;
  message: string;
}

/**
 * A case needs a diff that parses to at least one file with a hunk, and every
 * expectation must hit a new-side line of that file's hunks. The size limit is
 * checked before the diff is parsed.
 */
export function validateCase(
  input: { input_diff: string; expected_output: readonly EvalExpectation[] },
  parse: (raw: string) => UnifiedDiff,
): CaseValidationError | null {
  if (input.input_diff.length > MAX_CASE_DIFF_CHARS) {
    return {
      code: 'case_diff_too_large',
      message: `The diff is over ${MAX_CASE_DIFF_CHARS} characters`,
    };
  }
  const files = parse(input.input_diff).files.filter((f) => f.hunks.length > 0);
  if (files.length === 0) {
    return { code: 'invalid_diff', message: 'The diff has no file with a hunk' };
  }
  const linesByFile = new Map<string, Set<number>>();
  for (const f of files) {
    const set = linesByFile.get(f.path) ?? new Set<number>();
    for (const h of f.hunks) for (const n of h.newLineNumbers) set.add(n);
    linesByFile.set(f.path, set);
  }
  for (const [index, e] of input.expected_output.entries()) {
    const lines = linesByFile.get(e.file);
    const end = e.end_line ?? e.start_line;
    let hit = false;
    if (lines) for (let n = e.start_line; n <= end && !hit; n++) hit = lines.has(n);
    if (!hit) {
      return {
        code: 'expectation_not_in_diff',
        index,
        message: `Expectation ${index} (${e.file}:${e.start_line}) is not on a changed line of the diff`,
      };
    }
  }
  return null;
}

/** The status a new case is stored with: a case from a dismissed finding is always a draft. */
export function caseStatusOnCreate(
  input: Pick<EvalCaseInput, 'status'>,
  sourceDismissed: boolean,
): EvalCaseStatus {
  return sourceDismissed ? 'draft' : (input.status ?? 'active');
}

// ---- drafts from findings ------------------------------------------------------

/** A GitHub file patch (hunks, no file headers) as a one-file unified diff. */
export function patchToUnifiedDiff(path: string, patch: string): string {
  return `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${patch}\n`;
}

/** Accepted or dismissed: the only findings that can become cases. */
export function isTriaged(f: Pick<FindingRecord, 'accepted_at' | 'dismissed_at'>): boolean {
  return f.accepted_at != null || f.dismissed_at != null;
}

const MAX_NAME_CHARS = 200;

/** The unsaved case for a triaged finding: accepted -> must_find/active, dismissed -> must_not_flag/draft. */
export function draftFromFinding(input: {
  finding: FindingRecord;
  prTitle: string;
  prBody: string | null;
  patch: string;
  agentId: string;
}): EvalCaseDraft {
  const { finding: f } = input;
  const accepted = f.accepted_at != null;
  return {
    name: f.title.slice(0, MAX_NAME_CHARS),
    kind: accepted ? 'must_find' : 'must_not_flag',
    status: accepted ? 'active' : 'draft',
    input_diff: patchToUnifiedDiff(f.file, input.patch),
    input_meta: { title: input.prTitle, body: input.prBody ?? '' },
    expected_output: [
      {
        file: f.file,
        start_line: f.start_line,
        end_line: f.end_line,
        severity: f.severity,
        category: f.category,
        title: f.title,
      },
    ],
    notes: null,
    source_finding_id: f.id,
    owner_id: input.agentId,
  };
}

// ---- dataset version -----------------------------------------------------------

/** FNV-1a 32-bit over the sorted `id:version` lines, 8 lowercase hex chars. */
export function datasetVersion(cases: readonly { id: string; version: number }[]): string {
  const text = cases
    .map((c) => `${c.id}:${c.version}`)
    .sort()
    .join('\n');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// ---- scoring --------------------------------------------------------------------

export interface CaseScore {
  status: 'pass' | 'fail';
  /** Indexes of matched must_find expectations, or of must_not_flag ranges that were hit. */
  matched: number[];
  tp: number;
  fp: number;
  unlabeled: number;
  expectedCount: number;
  predictedCount: number;
  mustFindTotal: number;
  mustFindMatched: number;
  dropped: number;
}

/**
 * Score one case against the findings that survived the grounding gate.
 * TP = a prediction overlapping a must_find expectation; FP = a prediction
 * overlapping a must_not_flag range; anything else is unlabeled.
 */
export function scoreCase(
  kind: EvalCaseKind,
  expectations: readonly EvalExpectation[],
  predictions: readonly Finding[],
  droppedCount: number,
): CaseScore {
  const hitsAny = (p: Finding) => expectations.some((e) => overlaps(p, e));
  const matched = expectations.flatMap((e, i) => (predictions.some((p) => overlaps(p, e)) ? [i] : []));
  const labeled = predictions.filter(hitsAny).length;
  const mustFind = kind === 'must_find';
  return {
    status: mustFind
      ? matched.length === expectations.length
        ? 'pass'
        : 'fail'
      : labeled === 0
        ? 'pass'
        : 'fail',
    matched,
    tp: mustFind ? labeled : 0,
    fp: mustFind ? 0 : labeled,
    unlabeled: predictions.length - labeled,
    expectedCount: expectations.length,
    predictedCount: predictions.length,
    mustFindTotal: mustFind ? expectations.length : 0,
    mustFindMatched: mustFind ? matched.length : 0,
    dropped: droppedCount,
  };
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const ratio = (num: number, den: number): number | null => (den === 0 ? null : num / den);

/** Run-level metrics from the scored (non-errored) cases. No model call. */
export function aggregateMetrics(scores: readonly CaseScore[], erroredCount: number): EvalMetrics {
  const tp = sum(scores.map((s) => s.tp));
  const fp = sum(scores.map((s) => s.fp));
  const predicted = sum(scores.map((s) => s.predictedCount));
  const dropped = sum(scores.map((s) => s.dropped));
  return {
    recall: ratio(sum(scores.map((s) => s.mustFindMatched)), sum(scores.map((s) => s.mustFindTotal))),
    precision: ratio(tp, tp + fp),
    grounding_pass_rate: ratio(predicted, predicted + dropped),
    invalid_citations: dropped,
    unlabeled_count: sum(scores.map((s) => s.unlabeled)),
    cases_passed: scores.filter((s) => s.status === 'pass').length,
    cases_scored: scores.length,
    cases_errored: erroredCount,
  };
}

// ---- deltas and alert -------------------------------------------------------------

const diff = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a - b);

/** Latest minus previous, as fractions; null when either run is missing. */
export function metricDeltas(latest: EvalMetrics | null, previous: EvalMetrics | null): EvalMetricDeltas | null {
  if (!latest || !previous) return null;
  return {
    recall: diff(latest.recall, previous.recall),
    precision: diff(latest.precision, previous.precision),
    grounding_pass_rate: diff(latest.grounding_pass_rate, previous.grounding_pass_rate),
    invalid_citations: latest.invalid_citations - previous.invalid_citations,
    cases_passed: latest.cases_passed - previous.cases_passed,
  };
}

const ALERT_ORDER: EvalAlertMetric[] = ['recall', 'precision', 'grounding_pass_rate'];

/**
 * The metric that dropped most, when at least one dropped by `ALERT_DROP_POINTS`
 * (points = fraction x 100, one decimal). Ties go recall > precision > grounding.
 */
export function regressionAlert(
  latest: { metrics: EvalMetrics; agent_version: number } | null,
  previous: { metrics: EvalMetrics } | null,
): EvalAlert | null {
  if (!latest || !previous) return null;
  let best: EvalAlert | null = null;
  for (const metric of ALERT_ORDER) {
    const now = latest.metrics[metric];
    const before = previous.metrics[metric];
    if (now === null || before === null) continue;
    const drop = Math.round((before - now) * 100 * 10) / 10;
    if (drop >= ALERT_DROP_POINTS && (best === null || drop > best.drop_points)) {
      best = { metric, drop_points: drop, agent_version: latest.agent_version };
    }
  }
  return best;
}

// ---- run starts ----------------------------------------------------------------------

/** Why a suite run cannot start, checked in this order; null when it can. */
export function startBlockReason(args: { hasRunning: boolean; activeCount: number }): EvalSkipReason | null {
  if (args.hasRunning) return 'eval_run_in_progress';
  if (args.activeCount === 0) return 'no_eval_cases';
  if (args.activeCount > MAX_SUITE_CASES) return 'too_many_eval_cases';
  return null;
}

/** Total of the known costs, rounded to 10 decimals; null when none is known. */
export function sumKnownCosts(costs: readonly (number | null)[]): number | null {
  const known = costs.filter((c): c is number => c !== null);
  if (known.length === 0) return null;
  return Math.round(sum(known) * 1e10) / 1e10;
}

type DoneRun = Pick<EvalRunSummary, 'id' | 'started_at' | 'metrics'>;

/** Trend points of done suite runs since a time, oldest first. Runs without metrics are skipped. */
export function trendPoints(runs: readonly DoneRun[], sinceIso: string): EvalTrendPoint[] {
  return runs
    .filter((r) => r.metrics !== null && r.started_at >= sinceIso)
    .sort((a, b) => (a.started_at < b.started_at ? -1 : a.started_at > b.started_at ? 1 : 0))
    .map((r) => ({
      run_id: r.id,
      started_at: r.started_at,
      recall: r.metrics!.recall,
      precision: r.metrics!.precision,
      grounding_pass_rate: r.metrics!.grounding_pass_rate,
    }));
}

/** Recall of the last done suite runs, oldest first, runs with no recall dropped. */
export function sparkline(runs: readonly DoneRun[]): number[] {
  return [...runs]
    .sort((a, b) => (a.started_at < b.started_at ? -1 : a.started_at > b.started_at ? 1 : 0))
    .slice(-SPARKLINE_POINTS)
    .flatMap((r) => (r.metrics?.recall != null ? [r.metrics.recall] : []));
}

// ---- sensitivity -----------------------------------------------------------------------

type Row = EvalMetrics;

const sameMetrics = (a: Row, b: Row) =>
  a.recall === b.recall &&
  a.precision === b.precision &&
  a.grounding_pass_rate === b.grounding_pass_rate &&
  a.invalid_citations === b.invalid_citations;

/** `changed` must move at least one metric off `baseline`; `bad` recall must be below `baseline` recall. */
export function checkSensitivity(rows: { baseline: Row; changed: Row; bad: Row }): {
  ok: boolean;
  failures: ('changed_equals_baseline' | 'bad_not_worse')[];
} {
  const failures: ('changed_equals_baseline' | 'bad_not_worse')[] = [];
  if (sameMetrics(rows.changed, rows.baseline)) failures.push('changed_equals_baseline');
  const { recall: base } = rows.baseline;
  const { recall: bad } = rows.bad;
  if (base === null || bad === null || bad >= base) failures.push('bad_not_worse');
  return { ok: failures.length === 0, failures };
}
