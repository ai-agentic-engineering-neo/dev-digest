import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { EvalExpectation } from '@devdigest/shared';
import { aggregateRun, normalizePath, scoreExecution, type ExecutionInput } from '../src/modules/eval/scoring.js';

const find = (file: string, s: number, e = s) => ({ file, start_line: s, end_line: e });
const must = (file: string, s: number, e = s): EvalExpectation => ({ kind: 'must_find', file, start_line: s, end_line: e });
const not = (file: string, s: number, e = s): EvalExpectation => ({ kind: 'must_not_flag', file, start_line: s, end_line: e });
const NONE: EvalExpectation = { kind: 'must_not_flag', scope: 'whole_diff' };

describe('scoring: matching (AC-39)', () => {
  it('strips a leading ./ only and compares paths exactly', () => {
    // "./src/a.ts" equals "src/a.ts"; a different path or a partial path does not match.
    expect(normalizePath('./src/a.ts')).toBe('src/a.ts');
    expect(scoreExecution([must('./src/a.ts', 5)], [find('src/a.ts', 5)], 0).mustFindSatisfied).toBe(1);
    expect(scoreExecution([must('a.ts', 5)], [find('src/a.ts', 5)], 0).mustFindSatisfied).toBe(0);
  });

  it('treats the line range as inclusive on both edges', () => {
    // Touching at the first or last line counts; one line beyond does not.
    expect(scoreExecution([must('a', 10, 20)], [find('a', 20, 30)], 0).mustFindSatisfied).toBe(1);
    expect(scoreExecution([must('a', 10, 20)], [find('a', 1, 10)], 0).mustFindSatisfied).toBe(1);
    expect(scoreExecution([must('a', 10, 20)], [find('a', 21, 30)], 0).mustFindSatisfied).toBe(0);
    expect(scoreExecution([must('a', 10, 20)], [find('a', 1, 9)], 0).mustFindSatisfied).toBe(0);
  });

  it('ignores severity, category and title (AC-39)', () => {
    // The expectation names a severity, the finding has another: still a match.
    const exp: EvalExpectation = { ...must('a', 3), severity: 'CRITICAL', title: 'X' };
    const f = { ...find('a', 3), severity: 'SUGGESTION', title: 'other' };
    expect(scoreExecution([exp], [f], 0).mustFindSatisfied).toBe(1);
  });
});

describe('scoring: expectations (AC-40..45)', () => {
  it('counts several matching findings once for a must_find', () => {
    // Two findings on the same lines satisfy the single expectation once.
    const s = scoreExecution([must('a', 3)], [find('a', 3), find('a', 3)], 0);
    expect(s.mustFindSatisfied).toBe(1);
    expect(s.mustFindTotal).toBe(1);
  });

  it('violates must_not_flag when any grounded finding matches', () => {
    // A finding on the guarded range violates it; a finding elsewhere does not.
    expect(scoreExecution([not('a', 3)], [find('a', 3)], 0).mustNotFlagViolated).toBe(1);
    expect(scoreExecution([not('a', 3)], [find('a', 9)], 0).mustNotFlagViolated).toBe(0);
  });

  it('violates "expect no findings" with any grounded finding', () => {
    // Whole-diff expectation: any finding in any file violates it, none passes it.
    expect(scoreExecution([NONE], [find('zzz', 1)], 0).passed).toBe(false);
    expect(scoreExecution([NONE], [], 0).passed).toBe(true);
  });

  it('counts unlabelled findings and invalid citations separately (AC-44)', () => {
    // One finding matches, one matches nothing (unlabelled); 2 were dropped (invalid).
    const s = scoreExecution([must('a', 3)], [find('a', 3), find('b', 1)], 2);
    expect(s.unlabelled).toBe(1);
    expect(s.invalidCitations).toBe(2);
    expect(s.mustFindSatisfied).toBe(1);
  });

  it('passes a case only when every must_find is met and no must_not_flag is hit (AC-45)', () => {
    // One missing must_find fails the case even if the other is met.
    expect(scoreExecution([must('a', 1), must('a', 50)], [find('a', 1)], 0).passed).toBe(false);
    expect(scoreExecution([must('a', 1), not('a', 50)], [find('a', 1)], 0).passed).toBe(true);
  });

  it('scores only against the case own expectations (AC-40)', () => {
    // Expectations of another case have no influence: only the given list is read.
    const s = scoreExecution([must('a', 1)], [find('other-case-file', 1)], 0);
    expect(s.mustFindSatisfied).toBe(0);
  });

  it('is deterministic for the same input (AC-38)', () => {
    // Two calls with equal arguments return deep-equal results.
    const args = [[must('a', 1), not('a', 9)], [find('a', 1), find('a', 9)], 1] as const;
    expect(scoreExecution(...args)).toEqual(scoreExecution(...args));
  });
});

const exec = (caseId: string, trial: number, exps: EvalExpectation[], fs: ReturnType<typeof find>[], dropped = 0): ExecutionInput => ({
  caseId,
  trial,
  errored: false,
  score: scoreExecution(exps, fs, dropped),
});

describe('scoring: aggregation (AC-43, AC-46, AC-47)', () => {
  it('computes recall, precision and grounding pass rate', () => {
    // recall 1/2, precision 1/(1+1), grounding 2/(2+2).
    const r = aggregateRun([
      exec('c1', 1, [must('a', 1), must('a', 50), not('a', 9)], [find('a', 1), find('a', 9)], 2),
    ]);
    expect(r.metrics.recall).toBe(0.5);
    expect(r.metrics.precision).toBe(0.5);
    expect(r.metrics.grounding_pass_rate).toBe(0.5);
  });

  it('gives null for a metric whose denominator is 0', () => {
    // No must_find, no findings, no drops: recall, precision and grounding are all null, never 0.
    const r = aggregateRun([exec('c1', 1, [NONE], [])]);
    expect(r.metrics.recall).toBeNull();
    expect(r.metrics.precision).toBeNull();
    expect(r.metrics.grounding_pass_rate).toBeNull();
    expect(r.metrics.cases_passed).toBe(1);
  });

  it('gives different recall/precision for different model outputs on the same cases (AC-47)', () => {
    // Same expectations; output A matches both, output B matches one and trips a must_not_flag.
    const exps = [must('a', 1), must('a', 5), not('a', 9)];
    const a = aggregateRun([exec('c', 1, exps, [find('a', 1), find('a', 5)])]);
    const b = aggregateRun([exec('c', 1, exps, [find('a', 1), find('a', 9)])]);
    expect(a.metrics.recall).toBe(1);
    expect(b.metrics.recall).toBe(0.5);
    expect(a.metrics.precision).toBe(1);
    expect(b.metrics.precision).toBe(0.5);
  });

  it('averages metrics over trials and passes a case only if every trial passed (AC-35)', () => {
    // Trial 1 satisfies the expectation, trial 2 does not: recall mean 0.5, case failed with 1/2 trials.
    const r = aggregateRun([exec('c', 1, [must('a', 1)], [find('a', 1)]), exec('c', 2, [must('a', 1)], [])]);
    expect(r.metrics.recall).toBe(0.5);
    expect(r.cases[0]).toMatchObject({ status: 'failed', trialsPassed: 1, trialsTotal: 2 });
    expect(r.metrics.cases_passed).toBe(0);
  });

  it('keeps errored executions out of the metrics', () => {
    // The errored case is not scored; the other one defines the metrics.
    const r = aggregateRun([
      { caseId: 'bad', trial: 1, errored: true },
      exec('ok', 1, [must('a', 1)], [find('a', 1)]),
    ]);
    expect(r.metrics.cases_scored).toBe(1);
    expect(r.metrics.recall).toBe(1);
    expect(r.cases.find((c) => c.caseId === 'bad')?.status).toBe('errored');
  });
});

describe('scoring: purity (AC-38)', () => {
  it('imports nothing from adapters, platform or an LLM client', () => {
    // The module source has no import of adapters/platform/reviewer-core: it cannot call a model.
    const src = readFileSync(new URL('../src/modules/eval/scoring.ts', import.meta.url), 'utf8');
    const imports = src.match(/^import .*$/gm) ?? [];
    expect(imports.filter((l) => /adapters|platform|reviewer-core|openai|anthropic/.test(l))).toEqual([]);
  });
});
