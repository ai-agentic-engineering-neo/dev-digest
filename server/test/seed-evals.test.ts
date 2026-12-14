import { describe, it, expect } from 'vitest';
import { SEED_EVAL_CASES } from '../src/db/seed-evals.js';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { countChangedLines, validateCase } from '../src/modules/eval/helpers.js';

describe('curated eval seed data (AC-66)', () => {
  it('has at least 8 cases with unique names', () => {
    // Eight or more distinct names.
    expect(SEED_EVAL_CASES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(SEED_EVAL_CASES.map((c) => c.name)).size).toBe(SEED_EVAL_CASES.length);
  });

  it('passes validateCase and stays under the changed-line cap', () => {
    // Every case is valid against its own diff and small.
    for (const c of SEED_EVAL_CASES) {
      const parsed = parseUnifiedDiff(c.diff);
      expect(validateCase({ input_diff: c.diff, expectations: c.expectations }, parsed)).toEqual({ ok: true });
      expect(countChangedLines(parsed)).toBeLessThan(1500);
    }
  });

  it('covers must_find, must_not_flag and "expect no findings"', () => {
    // At least one range must_find, one range must_not_flag and one whole_diff case.
    const all = SEED_EVAL_CASES.flatMap((c) => c.expectations);
    expect(all.some((e) => e.kind === 'must_find')).toBe(true);
    expect(all.some((e) => e.kind === 'must_not_flag' && !('scope' in e))).toBe(true);
    expect(all.some((e) => 'scope' in e)).toBe(true);
  });
});
