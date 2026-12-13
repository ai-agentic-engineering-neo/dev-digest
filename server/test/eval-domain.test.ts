// Covers:
// - AC-42 overlaps: same file + overlapping lines matches; adjacent lines, other file, do not
// - AC-10 validateCase rejects a diff with no file/hunk (invalid_diff)
// - AC-11 validateCase rejects a diff over 100,000 chars before parsing (case_diff_too_large)
// - AC-12 validateCase names the index of an expectation outside the diff (expectation_not_in_diff)
// - AC-18 datasetVersion is order independent and changes after one version bump
// - AC-46 scoreCase pass/fail for must_find and must_not_flag cases
// - AC-43 a prediction overlapping a must_not_flag range lowers precision below 1.0
// - AC-44 recall and precision, null on a zero denominator
// - AC-45 grounding pass rate and invalid_citations, null when nothing was produced
// - AC-36 regressionAlert / metricDeltas on a drop of 1+ point
import { describe, it, expect } from 'vitest';
import type { EvalExpectation, EvalMetrics, Finding } from '@devdigest/shared';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import {
  aggregateMetrics,
  datasetVersion,
  metricDeltas,
  overlaps,
  regressionAlert,
  scoreCase,
  validateCase,
} from '../src/modules/eval/domain.js';

const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,2 +10,3 @@',
  ' keep',
  '+added one',
  '+added two',
  '',
].join('\n');

const finding = (file: string, start: number, end = start): Finding => ({
  id: `${file}:${start}`,
  severity: 'WARNING',
  category: 'bug',
  title: 't',
  file,
  start_line: start,
  end_line: end,
  rationale: 'r',
  confidence: 0.9,
});

const metrics = (over: Partial<EvalMetrics> = {}): EvalMetrics => ({
  recall: 1,
  precision: 1,
  grounding_pass_rate: 1,
  invalid_citations: 0,
  unlabeled_count: 0,
  cases_passed: 1,
  cases_scored: 1,
  cases_errored: 0,
  ...over,
});

describe('overlaps', () => {
  it('AC-42: same file with overlapping lines matches', () => {
    expect(
      overlaps({ file: 'a.ts', start_line: 5, end_line: 10 }, { file: 'a.ts', start_line: 10, end_line: 12 }),
    ).toBe(true);
  });
  it('AC-42: same file with adjacent lines does not match', () => {
    expect(
      overlaps({ file: 'a.ts', start_line: 5, end_line: 10 }, { file: 'a.ts', start_line: 11, end_line: 12 }),
    ).toBe(false);
  });
  it('AC-42: another file with the same lines does not match', () => {
    expect(overlaps({ file: 'a.ts', start_line: 5 }, { file: 'b.ts', start_line: 5 })).toBe(false);
  });
  it('AC-42: end_line defaults to start_line', () => {
    expect(overlaps({ file: 'a.ts', start_line: 5 }, { file: 'a.ts', start_line: 5, end_line: 7 })).toBe(true);
    expect(overlaps({ file: 'a.ts', start_line: 5 }, { file: 'a.ts', start_line: 6 })).toBe(false);
  });
});

describe('validateCase', () => {
  const ok: EvalExpectation = { file: 'src/a.ts', start_line: 11 };

  it('accepts a parsable diff with an expectation on a new-side line', () => {
    expect(validateCase({ input_diff: DIFF, expected_output: [ok] }, parseUnifiedDiff)).toBeNull();
  });

  it('AC-10: a diff that parses to no file with a hunk is invalid_diff', () => {
    const err = validateCase({ input_diff: 'not a diff', expected_output: [ok] }, parseUnifiedDiff);
    expect(err?.code).toBe('invalid_diff');
  });

  it('AC-11: a diff over 100,000 chars is case_diff_too_large and is not parsed', () => {
    let parsed = false;
    const err = validateCase({ input_diff: 'x'.repeat(100_001), expected_output: [ok] }, (raw) => {
      parsed = true;
      return parseUnifiedDiff(raw);
    });
    expect(err?.code).toBe('case_diff_too_large');
    expect(parsed).toBe(false);
  });

  it('AC-12: an expectation line outside the hunk names its index', () => {
    const err = validateCase(
      { input_diff: DIFF, expected_output: [ok, { file: 'src/a.ts', start_line: 99 }] },
      parseUnifiedDiff,
    );
    expect(err?.code).toBe('expectation_not_in_diff');
    expect(err?.index).toBe(1);
  });

  it('AC-12: one-hunk diff, line outside, gives index 0', () => {
    const err = validateCase(
      { input_diff: DIFF, expected_output: [{ file: 'src/a.ts', start_line: 1 }] },
      parseUnifiedDiff,
    );
    expect(err).toMatchObject({ code: 'expectation_not_in_diff', index: 0 });
  });

  it('AC-12: an expectation on a file not in the diff is an error', () => {
    const err = validateCase(
      { input_diff: DIFF, expected_output: [{ file: 'other.ts', start_line: 11 }] },
      parseUnifiedDiff,
    );
    expect(err).toMatchObject({ code: 'expectation_not_in_diff', index: 0 });
  });
});

describe('datasetVersion', () => {
  const a = { id: 'a', version: 1 };
  const b = { id: 'b', version: 2 };

  it('AC-18: same pairs in any order give the same 8-hex version', () => {
    const v = datasetVersion([a, b]);
    expect(v).toMatch(/^[0-9a-f]{8}$/);
    expect(datasetVersion([b, a])).toBe(v);
  });

  it('AC-18: one version bump changes it', () => {
    expect(datasetVersion([a, { ...b, version: 3 }])).not.toBe(datasetVersion([a, b]));
  });
});

describe('scoreCase', () => {
  it('AC-46: must_find passes when every expectation is matched', () => {
    const exp: EvalExpectation[] = [
      { file: 'a.ts', start_line: 1, end_line: 3 },
      { file: 'b.ts', start_line: 5 },
    ];
    const s = scoreCase('must_find', exp, [finding('a.ts', 2), finding('b.ts', 5)], 0);
    expect(s).toMatchObject({
      status: 'pass',
      matched: [0, 1],
      tp: 2,
      fp: 0,
      unlabeled: 0,
      expectedCount: 2,
      predictedCount: 2,
      mustFindTotal: 2,
      mustFindMatched: 2,
      dropped: 0,
    });
  });

  it('AC-46: must_find fails when one expectation is missed; other predictions are unlabeled', () => {
    const exp: EvalExpectation[] = [
      { file: 'a.ts', start_line: 1 },
      { file: 'b.ts', start_line: 5 },
    ];
    const s = scoreCase('must_find', exp, [finding('a.ts', 1), finding('c.ts', 9)], 1);
    expect(s.status).toBe('fail');
    expect(s.matched).toEqual([0]);
    expect(s.mustFindMatched).toBe(1);
    expect(s.unlabeled).toBe(1);
    expect(s.dropped).toBe(1);
  });

  it('AC-46: must_not_flag passes when no prediction overlaps', () => {
    const s = scoreCase('must_not_flag', [{ file: 'a.ts', start_line: 1, end_line: 3 }], [finding('a.ts', 4)], 0);
    expect(s).toMatchObject({ status: 'pass', fp: 0, tp: 0, mustFindTotal: 0, unlabeled: 1 });
  });

  it('AC-46/43: must_not_flag fails when a prediction overlaps a range', () => {
    const s = scoreCase('must_not_flag', [{ file: 'a.ts', start_line: 1, end_line: 3 }], [finding('a.ts', 3)], 0);
    expect(s).toMatchObject({ status: 'fail', fp: 1, tp: 0, matched: [0] });
  });
});

describe('aggregateMetrics', () => {
  const exp: EvalExpectation[] = [{ file: 'a.ts', start_line: 1 }];

  it('AC-44: recall is matched must_find expectations over all of them', () => {
    const hit = scoreCase('must_find', exp, [finding('a.ts', 1)], 0);
    const miss = scoreCase('must_find', exp, [], 0);
    const m = aggregateMetrics([hit, miss], 0);
    expect(m.recall).toBe(0.5);
    expect(m.cases_passed).toBe(1);
    expect(m.cases_scored).toBe(2);
  });

  it('AC-44: precision is TP / (TP + FP)', () => {
    const hit = scoreCase('must_find', exp, [finding('a.ts', 1)], 0);
    const fp = scoreCase('must_not_flag', exp, [finding('a.ts', 1)], 0);
    expect(aggregateMetrics([hit], 0).precision).toBe(1);
    expect(aggregateMetrics([hit, fp], 0).precision).toBe(0.5);
  });

  it('AC-43: adding a prediction on a must_not_flag range drops precision below 1.0', () => {
    const hit = scoreCase('must_find', exp, [finding('a.ts', 1)], 0);
    const clean = scoreCase('must_not_flag', [{ file: 'z.ts', start_line: 1 }], [], 0);
    const dirty = scoreCase('must_not_flag', [{ file: 'z.ts', start_line: 1 }], [finding('z.ts', 1)], 0);
    expect(aggregateMetrics([hit, clean], 0).precision).toBe(1);
    expect(aggregateMetrics([hit, dirty], 0).precision).toBeLessThan(1);
  });

  it('AC-44: unlabeled predictions do not lower precision', () => {
    const s = scoreCase('must_find', exp, [finding('a.ts', 1), finding('q.ts', 4)], 0);
    const m = aggregateMetrics([s], 0);
    expect(m.precision).toBe(1);
    expect(m.unlabeled_count).toBe(1);
  });

  it('AC-44: recall and precision are null when their denominators are 0', () => {
    const s = scoreCase('must_not_flag', exp, [], 0);
    const m = aggregateMetrics([s], 0);
    expect(m.recall).toBeNull();
    expect(m.precision).toBeNull();
  });

  it('AC-45: 3 kept, 1 dropped gives grounding 0.75 and invalid_citations 1', () => {
    const s = scoreCase('must_find', exp, [finding('a.ts', 1), finding('b.ts', 1), finding('c.ts', 1)], 1);
    const m = aggregateMetrics([s], 0);
    expect(m.grounding_pass_rate).toBe(0.75);
    expect(m.invalid_citations).toBe(1);
  });

  it('AC-45: grounding is null when nothing was predicted or dropped', () => {
    const m = aggregateMetrics([scoreCase('must_find', exp, [], 0)], 0);
    expect(m.grounding_pass_rate).toBeNull();
  });

  it('carries the errored count through', () => {
    expect(aggregateMetrics([], 2).cases_errored).toBe(2);
  });
});

describe('regressionAlert', () => {
  it('AC-36: a 2-point precision drop alerts with agent version', () => {
    const alert = regressionAlert(
      { metrics: metrics({ precision: 0.91 }), agent_version: 7 },
      { metrics: metrics({ precision: 0.93 }) },
    );
    expect(alert).toEqual({ metric: 'precision', drop_points: 2, agent_version: 7 });
  });

  it('AC-36: a 0.5-point drop gives null', () => {
    expect(
      regressionAlert(
        { metrics: metrics({ precision: 0.925 }), agent_version: 7 },
        { metrics: metrics({ precision: 0.93 }) },
      ),
    ).toBeNull();
  });

  it('AC-36: largest drop wins', () => {
    const alert = regressionAlert(
      { metrics: metrics({ recall: 0.7, precision: 0.9 }), agent_version: 2 },
      { metrics: metrics({ recall: 0.8, precision: 0.95 }) },
    );
    expect(alert?.metric).toBe('recall');
  });

  it('AC-36: ties resolve recall over precision over grounding', () => {
    const alert = regressionAlert(
      { metrics: metrics({ recall: 0.5, precision: 0.5, grounding_pass_rate: 0.5 }), agent_version: 1 },
      { metrics: metrics({ recall: 0.75, precision: 0.75, grounding_pass_rate: 0.75 }) },
    );
    expect(alert?.metric).toBe('recall');
  });

  it('AC-36: no alert without a previous or latest run', () => {
    expect(regressionAlert(null, { metrics: metrics() })).toBeNull();
    expect(regressionAlert({ metrics: metrics(), agent_version: 1 }, null)).toBeNull();
  });
});

describe('metricDeltas', () => {
  it('is null without both runs', () => {
    expect(metricDeltas(null, metrics())).toBeNull();
    expect(metricDeltas(metrics(), null)).toBeNull();
  });

  it('is latest minus previous as fractions', () => {
    const d = metricDeltas(
      metrics({ recall: 0.75, cases_passed: 3, invalid_citations: 2 }),
      metrics({ recall: 0.5, cases_passed: 1, invalid_citations: 1 }),
    );
    expect(d?.recall).toBeCloseTo(0.25, 10);
    expect(d?.cases_passed).toBe(2);
    expect(d?.invalid_citations).toBe(1);
  });
});
