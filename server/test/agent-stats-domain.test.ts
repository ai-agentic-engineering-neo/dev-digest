import { describe, expect, it } from 'vitest';
import {
  acceptRate,
  averageOfDone,
  costDelta,
  fillDays,
  isoWeekStart,
  skillShares,
  statsWindow,
  toStats,
  topCategories,
  utcDay,
  weekBuckets,
  weekStarts,
  type RunRow,
} from '../src/modules/agent-stats/domain.js';

// Sunday 2026-11-29, 21:30 UTC.
const NOW = new Date('2026-11-29T21:30:00Z');

const run = (iso: string, over: Partial<RunRow> = {}): RunRow => ({
  ranAt: new Date(iso),
  status: 'done',
  durationMs: 1000,
  costUsd: 0.01,
  ...over,
});

describe('windows', () => {
  it('covers the last 30 UTC days with today last, and the 30 days before', () => {
    const w = statsWindow(NOW);
    expect(w.days).toHaveLength(30);
    expect(w.days[0]).toBe('2026-10-31');
    expect(w.days[29]).toBe('2026-11-29');
    expect(w.start.toISOString()).toBe('2026-10-31T00:00:00.000Z');
    expect(w.previousStart.toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });

  it('puts Sunday 23:59 UTC in the week that started on Monday', () => {
    expect(utcDay(isoWeekStart(new Date('2026-11-29T23:59:59Z')))).toBe('2026-11-23');
    expect(utcDay(isoWeekStart(new Date('2026-11-30T00:00:00Z')))).toBe('2026-11-30');
  });

  it('lists 6 ISO weeks, current week last', () => {
    expect(weekStarts(NOW)).toEqual(['2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
  });
});

describe('aggregates', () => {
  it('fills missing days with zero', () => {
    const days = ['2026-11-27', '2026-11-28', '2026-11-29'];
    const points = fillDays(days, [run('2026-11-27T10:00:00Z'), run('2026-11-29T01:00:00Z'), run('2026-11-29T23:00:00Z')]);
    expect(points).toEqual([
      { label: '2026-11-27', value: 1 },
      { label: '2026-11-28', value: 0 },
      { label: '2026-11-29', value: 2 },
    ]);
  });

  it('averages only done runs that recorded the value', () => {
    const runs = [
      run('2026-11-29T00:00:00Z', { costUsd: 0.02 }),
      run('2026-11-29T00:00:00Z', { costUsd: 0.04 }),
      run('2026-11-29T00:00:00Z', { costUsd: null }),
      run('2026-11-29T00:00:00Z', { status: 'failed', costUsd: 1 }),
    ];
    expect(averageOfDone(runs, (r) => r.costUsd)).toBeCloseTo(0.03);
    expect(averageOfDone([run('2026-11-29T00:00:00Z', { status: 'failed' })], (r) => r.costUsd)).toBeNull();
  });

  it('accept rate is null until something is decided', () => {
    expect(acceptRate(0, 0)).toBeNull();
    expect(acceptRate(3, 1)).toBe(0.75);
    expect(acceptRate(0, 2)).toBe(0);
  });

  it('cost delta needs both windows and keeps the sign', () => {
    expect(costDelta(0.04, null)).toBeNull();
    expect(costDelta(null, 0.05)).toBeNull();
    expect(costDelta(0.04, 0.05)).toBeCloseTo(-0.01);
  });

  it('buckets severities by ISO week and ignores days outside the chart', () => {
    const weeks = ['2026-11-16', '2026-11-23'];
    const buckets = weekBuckets(weeks, [
      { day: '2026-11-23', severity: 'CRITICAL', count: 1 },
      { day: '2026-11-29', severity: 'WARNING', count: 2 },
      { day: '2026-11-22', severity: 'suggestion', count: 3 },
      { day: '2026-11-01', severity: 'WARNING', count: 9 },
      { day: '2026-11-24', severity: 'INFO', count: 5 },
    ]);
    expect(buckets).toEqual([
      { week_start: '2026-11-16', critical: 0, warning: 0, suggestion: 3 },
      { week_start: '2026-11-23', critical: 1, warning: 2, suggestion: 0 },
    ]);
  });

  it('keeps the top 5 categories and sums the rest as other', () => {
    const cats = topCategories([
      { category: 'security', count: 9 },
      { category: 'Bug', count: 5 },
      { category: 'bug', count: 1 },
      { category: 'perf', count: 4 },
      { category: 'style', count: 3 },
      { category: 'test', count: 3 },
      { category: 'docs', count: 2 },
      { category: 'other', count: 1 },
    ]);
    expect(cats).toEqual([
      { category: 'security', count: 9 },
      { category: 'bug', count: 6 },
      { category: 'perf', count: 4 },
      { category: 'style', count: 3 },
      { category: 'test', count: 3 },
      { category: 'other', count: 3 },
    ]);
    expect(topCategories([{ category: 'bug', count: 2 }])).toEqual([{ category: 'bug', count: 2 }]);
  });

  it('skill shares are over traced runs, keyed by id, newest name, top 5', () => {
    const at = (d: string) => new Date(`2026-11-${d}T10:00:00Z`);
    const shares = skillShares([
      { ranAt: at('20'), skills: [{ id: 's1', name: 'old-name' }, { id: 's2', name: 'b' }] },
      { ranAt: at('25'), skills: [{ id: 's1', name: 'new-name' }, { id: 's1', name: 'new-name' }] },
      { ranAt: at('26'), skills: [] },
      { ranAt: at('27'), skills: [{ id: 's3', name: 'a' }, { id: 's4', name: 'c' }, { id: 's5', name: 'd' }, { id: 's6', name: 'e' }] },
    ]);
    expect(shares.traced_runs).toBe(4);
    expect(shares.items).toHaveLength(5);
    expect(shares.items[0]).toEqual({ skill_id: 's1', name: 'new-name', runs: 2, share: 0.5 });
    expect(shares.items.slice(1).map((i) => i.name)).toEqual(['a', 'b', 'c', 'd']);
    expect(skillShares([])).toEqual({ traced_runs: 0, items: [] });
  });
});

describe('toStats', () => {
  it('splits the current and previous windows', () => {
    const stats = toStats({
      agentId: 'a1',
      now: NOW,
      runs: [
        run('2026-11-29T10:00:00Z', { costUsd: 0.04, durationMs: 6000 }),
        run('2026-11-01T10:00:00Z', { costUsd: 0.02, durationMs: 2000 }),
        run('2026-11-02T10:00:00Z', { status: 'failed', costUsd: null, durationMs: null }),
        // Previous window only.
        run('2026-10-15T10:00:00Z', { costUsd: 0.05 }),
      ],
      outcomes: { accepted: 3, dismissed: 1 },
      severityByDay: [],
      categories: [],
      traced: [],
      recentRuns: [],
    });
    expect(stats.window_days).toBe(30);
    expect(stats.runs_30d).toBe(3);
    expect(stats.avg_cost_usd).toBeCloseTo(0.03);
    expect(stats.avg_cost_delta_usd).toBeCloseTo(-0.02);
    expect(stats.avg_duration_ms).toBe(4000);
    expect(stats.accept_rate).toBe(0.75);
    expect(stats.runs_by_day.reduce((s, p) => s + p.value, 0)).toBe(3);
    expect(stats.severity_by_week).toHaveLength(6);
  });
});
