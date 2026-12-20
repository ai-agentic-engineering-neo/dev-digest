import { describe, it, expect } from 'vitest';
import { estimateFor, median, type EstimateRun } from '../src/modules/multi-agent/domain.js';

const run = (over: Partial<EstimateRun> = {}): EstimateRun => ({
  prId: 'pr-2',
  status: 'done',
  source: 'local',
  model: 'm1',
  durationMs: 8000,
  costUsd: 0.05,
  ranAt: '2026-01-01T00:00:00Z',
  ...over,
});
const current = { prId: 'pr-1', model: 'm1' };

describe('median', () => {
  it('odd, even and empty', () => {
    expect(median([9, 7, 8])).toBe(8);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([7001, 8000])).toBe(7500.5);
    expect(median([])).toBeNull();
  });
});

describe('estimateFor', () => {
  it('uses the latest run on this PR', () => {
    const thisPr = run({ prId: 'pr-1', durationMs: 8200, costUsd: 0.06 });
    expect(estimateFor({ thisPr, recent: [run()] }, current)).toEqual({
      duration_ms: 8200,
      cost_usd: 0.06,
      basis: 'this_pr',
      sample: 1,
    });
  });
  it('falls back to medians of recent runs', () => {
    const recent = [7000, 8000, 9000].map((d, i) => run({ durationMs: d, costUsd: 0.04 + i * 0.01 }));
    expect(estimateFor({ thisPr: null, recent }, current)).toEqual({
      duration_ms: 8000,
      cost_usd: 0.05,
      basis: 'history',
      sample: 3,
    });
  });
  it('rounds an even-count duration median', () => {
    const recent = [run({ durationMs: 7001 }), run({ durationMs: 8000 })];
    expect(estimateFor({ thisPr: null, recent }, current).duration_ms).toBe(7501);
  });
  it('is none without history', () => {
    expect(estimateFor({ thisPr: null, recent: [] }, current)).toEqual({
      duration_ms: null,
      cost_usd: null,
      basis: 'none',
      sample: 0,
    });
  });
  it('ignores failed runs, ci runs and other models', () => {
    const recent = [
      run({ status: 'failed' }),
      run({ source: 'ci' }),
      run({ model: 'other' }),
      run({ durationMs: 5000, costUsd: 0.02 }),
    ];
    expect(estimateFor({ thisPr: null, recent }, current)).toMatchObject({
      duration_ms: 5000,
      cost_usd: 0.02,
      sample: 1,
    });
  });
});
