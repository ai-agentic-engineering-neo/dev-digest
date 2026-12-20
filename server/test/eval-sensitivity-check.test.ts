// Covers:
// - AC-52 checkSensitivity passes when changed differs from baseline and bad recall is lower
// - AC-52 fails "changed_equals_baseline" when changed equals baseline on every metric
// - AC-52 fails "bad_not_worse" when bad recall is not lower than baseline recall (or either is null)
// - AC-52 both checks can fail together
import { describe, it, expect } from 'vitest';
import type { EvalMetrics } from '@devdigest/shared';
import { checkSensitivity } from '../src/modules/eval/domain.js';

const m = (over: Partial<EvalMetrics> = {}): EvalMetrics => ({
  recall: 0.8,
  precision: 0.9,
  grounding_pass_rate: 1,
  invalid_citations: 0,
  unlabeled_count: 0,
  cases_passed: 4,
  cases_scored: 5,
  cases_errored: 0,
  ...over,
});

describe('checkSensitivity', () => {
  it('AC-52: ok when changed differs and bad is worse', () => {
    expect(
      checkSensitivity({ baseline: m(), changed: m({ precision: 0.7 }), bad: m({ recall: 0.2 }) }),
    ).toEqual({ ok: true, failures: [] });
  });

  it('AC-52: changed equal to baseline fails changed_equals_baseline', () => {
    const r = checkSensitivity({ baseline: m(), changed: m(), bad: m({ recall: 0.2 }) });
    expect(r.ok).toBe(false);
    expect(r.failures).toEqual(['changed_equals_baseline']);
  });

  it('AC-52: a difference in invalid_citations alone counts as different', () => {
    const r = checkSensitivity({
      baseline: m(),
      changed: m({ invalid_citations: 1 }),
      bad: m({ recall: 0.2 }),
    });
    expect(r.ok).toBe(true);
  });

  it('AC-52: bad recall not lower than baseline fails bad_not_worse', () => {
    const r = checkSensitivity({ baseline: m(), changed: m({ precision: 0.5 }), bad: m() });
    expect(r.failures).toEqual(['bad_not_worse']);
  });

  it('AC-52: a null recall fails bad_not_worse', () => {
    const r = checkSensitivity({
      baseline: m({ recall: null }),
      changed: m({ precision: 0.5 }),
      bad: m({ recall: 0.1 }),
    });
    expect(r.failures).toContain('bad_not_worse');
  });

  it('AC-52: both checks can fail together', () => {
    const r = checkSensitivity({ baseline: m(), changed: m(), bad: m() });
    expect(r.ok).toBe(false);
    expect([...r.failures].sort()).toEqual(['bad_not_worse', 'changed_equals_baseline']);
  });
});
