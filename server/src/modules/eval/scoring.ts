/**
 * Deterministic eval scoring. Pure: no LLM, no clock, no network.
 * Matching is by file + inclusive line overlap only (severity, category, title
 * and wording never affect it).
 */
import type { EvalExpectation, EvalMetrics, EvalResultStatus } from '@devdigest/shared';

export interface ScoredFinding {
  file: string;
  start_line: number;
  end_line: number;
}

export interface Outcome {
  index: number;
  kind: 'must_find' | 'must_not_flag';
  /** must_find: a grounded finding matched it. must_not_flag: it was violated. */
  matched: boolean;
}

export interface ExecutionScore {
  outcomes: Outcome[];
  matchedFindingIdx: number[];
  /** Grounded findings that match no expectation at all. */
  unlabelled: number;
  /** Findings dropped by the grounding gate. */
  invalidCitations: number;
  grounded: number;
  mustFindTotal: number;
  mustFindSatisfied: number;
  mustNotFlagViolated: number;
  passed: boolean;
}

export function normalizePath(p: string): string {
  return p.startsWith('./') ? p.slice(2) : p;
}

function isWholeDiff(e: EvalExpectation): e is Extract<EvalExpectation, { scope: 'whole_diff' }> {
  return 'scope' in e;
}

function matches(e: EvalExpectation, f: ScoredFinding): boolean {
  if (isWholeDiff(e)) return true;
  if (normalizePath(e.file) !== normalizePath(f.file)) return false;
  const fLo = Math.min(f.start_line, f.end_line);
  const fHi = Math.max(f.start_line, f.end_line);
  return fLo <= e.end_line && e.start_line <= fHi;
}

/** Score ONE execution (one case, one trial) against that case's own expectations. */
export function scoreExecution(
  expectations: EvalExpectation[],
  grounded: ScoredFinding[],
  droppedCount: number,
): ExecutionScore {
  const matchedIdx = new Set<number>();
  const outcomes: Outcome[] = expectations.map((e, index) => {
    let hit = false;
    grounded.forEach((f, fi) => {
      if (matches(e, f)) {
        hit = true;
        matchedIdx.add(fi);
      }
    });
    return { index, kind: e.kind, matched: hit };
  });
  const mustFind = outcomes.filter((o) => o.kind === 'must_find');
  const mustFindSatisfied = mustFind.filter((o) => o.matched).length;
  const mustNotFlagViolated = outcomes.filter((o) => o.kind === 'must_not_flag' && o.matched).length;
  return {
    outcomes,
    matchedFindingIdx: [...matchedIdx].sort((a, b) => a - b),
    unlabelled: grounded.length - matchedIdx.size,
    invalidCitations: droppedCount,
    grounded: grounded.length,
    mustFindTotal: mustFind.length,
    mustFindSatisfied,
    mustNotFlagViolated,
    passed: mustFindSatisfied === mustFind.length && mustNotFlagViolated === 0,
  };
}

export interface ExecutionInput {
  caseId: string;
  trial: number;
  errored: boolean;
  score?: ExecutionScore;
}

export interface CaseAggregate {
  caseId: string;
  status: EvalResultStatus;
  trialsPassed: number;
  trialsTotal: number;
}

export interface RunAggregate {
  metrics: EvalMetrics;
  cases: CaseAggregate[];
}

function ratio(num: number, den: number): number | null {
  return den === 0 ? null : num / den;
}

function mean(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length === 0 ? null : v.reduce((a, b) => a + b, 0) / v.length;
}

/**
 * Aggregate a run: per-trial metrics first, then the mean over trials that have
 * a value. Errored executions stay out of the metrics. A case passes only if it
 * passed in every trial; a case whose trials all errored is `errored`.
 */
export function aggregateRun(executions: ExecutionInput[]): RunAggregate {
  const trials = [...new Set(executions.map((e) => e.trial))].sort((a, b) => a - b);
  const perTrial = trials.map((t) => {
    const ok = executions.filter((e) => e.trial === t && !e.errored && e.score);
    const sum = (pick: (s: ExecutionScore) => number) => ok.reduce((n, e) => n + pick(e.score!), 0);
    const sat = sum((s) => s.mustFindSatisfied);
    const total = sum((s) => s.mustFindTotal);
    const viol = sum((s) => s.mustNotFlagViolated);
    const grounded = sum((s) => s.grounded);
    const dropped = sum((s) => s.invalidCitations);
    return {
      recall: ratio(sat, total),
      precision: ratio(sat, sat + viol),
      grounding: ratio(grounded, grounded + dropped),
    };
  });

  const caseIds = [...new Set(executions.map((e) => e.caseId))];
  const cases: CaseAggregate[] = caseIds.map((caseId) => {
    const runs = executions.filter((e) => e.caseId === caseId);
    const errored = runs.filter((r) => r.errored).length;
    const passed = runs.filter((r) => !r.errored && r.score?.passed).length;
    const status: EvalResultStatus =
      errored === runs.length ? 'errored' : passed === runs.length ? 'passed' : 'failed';
    return { caseId, status, trialsPassed: passed, trialsTotal: runs.length };
  });

  const scored = executions.filter((e) => !e.errored && e.score);
  return {
    metrics: {
      recall: mean(perTrial.map((p) => p.recall)),
      precision: mean(perTrial.map((p) => p.precision)),
      grounding_pass_rate: mean(perTrial.map((p) => p.grounding)),
      cases_passed: cases.filter((c) => c.status === 'passed').length,
      cases_scored: cases.filter((c) => c.status !== 'errored').length,
      invalid_citations: scored.reduce((n, e) => n + e.score!.invalidCitations, 0),
      unlabelled_findings: scored.reduce((n, e) => n + e.score!.unlabelled, 0),
    },
    cases,
  };
}
