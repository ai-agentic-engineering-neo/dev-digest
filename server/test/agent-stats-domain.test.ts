import { describe, it, expect } from 'vitest';
import {
  buildAgentStats,
  dayLabels,
  ratio,
  statsWindow,
  utcWeekStart,
  weekLabels,
  zeroFill,
  type AgentStatsRaw,
} from '../src/modules/agent-stats/domain.js';

// Wednesday 2026-12-02 00:30 UTC — late evening of Dec 1 in the Americas.
const NOW = new Date('2026-12-02T00:30:00.000Z');

function emptyRaw(over: Partial<AgentStatsRaw> = {}): AgentStatsRaw {
  return {
    runTotals: { runs: 0, runsPrev: 0, costed: 0, costSum: 0, costedPrev: 0, costSumPrev: 0, avgDurationMs: null },
    findingGroups: [],
    trend: [],
    runsPerDay: [],
    weeklySeverity: [],
    tracedRuns: 0,
    skills: [],
    recentRuns: [],
    ...over,
  };
}

describe('agent-stats window math (UTC)', () => {
  it('dayLabels returns `count` UTC days ending today, oldest first', () => {
    expect(dayLabels(NOW, 3)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
    expect(dayLabels(NOW, 1)).toEqual(['2026-12-02']);
  });

  it('dayLabels crosses month/year boundaries', () => {
    expect(dayLabels(new Date('2027-01-01T12:00:00Z'), 3)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ]);
  });

  it('utcWeekStart is the Monday of the week (Sunday belongs to the previous Monday)', () => {
    expect(utcWeekStart(NOW).toISOString()).toBe('2026-11-30T00:00:00.000Z');
    expect(utcWeekStart(new Date('2026-12-06T23:59:00Z')).toISOString()).toBe('2026-11-30T00:00:00.000Z');
    expect(utcWeekStart(new Date('2026-11-30T00:00:00Z')).toISOString()).toBe('2026-11-30T00:00:00.000Z');
  });

  it('weekLabels returns consecutive Mondays ending with the current week', () => {
    expect(weekLabels(NOW, 3)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
  });

  it('statsWindow derives current, previous and series bounds', () => {
    const w = statsWindow(NOW, 7);
    expect(w.from.toISOString()).toBe('2026-11-25T00:30:00.000Z');
    expect(w.prevFrom.toISOString()).toBe('2026-11-18T00:30:00.000Z');
    expect(w.dayLabels).toHaveLength(7);
    expect(w.perDaySince.toISOString()).toBe('2026-11-26T00:00:00.000Z');
    expect(w.weekLabels).toHaveLength(6);
    expect(w.weeklySince.toISOString()).toBe('2026-10-26T00:00:00.000Z');
  });
});

describe('agent-stats helpers', () => {
  it('zeroFill keeps label order and fills gaps with 0', () => {
    expect(zeroFill(['a', 'b', 'c'], new Map([['b', 2], ['z', 9]]))).toEqual([
      { label: 'a', value: 0 },
      { label: 'b', value: 2 },
      { label: 'c', value: 0 },
    ]);
  });

  it('ratio is null on a zero denominator', () => {
    expect(ratio(1, 4)).toBe(0.25);
    expect(ratio(0, 0)).toBeNull();
  });
});

describe('buildAgentStats', () => {
  const agent = { id: 'a1', name: 'Security' };

  it('returns nulls and zero-filled series for an agent with no runs', () => {
    const s = buildAgentStats(agent, statsWindow(NOW, 30), emptyRaw());
    expect(s).toMatchObject({
      agent_id: 'a1',
      agent_name: 'Security',
      window_days: 30,
      runs: 0,
      findings_total: 0,
      pending: 0,
      accept_rate: null,
      dismiss_rate: null,
      avg_findings_per_run: null,
      total_cost_usd: null,
      avg_cost_usd: null,
      avg_cost_usd_prev: null,
      avg_latency_ms: null,
      findings_by_severity: { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 },
      skills_usage: [],
      findings_by_category: [],
      recent_runs: [],
    });
    expect(s.runs_per_day).toHaveLength(30);
    expect(s.runs_per_day.every((p) => p.value === 0)).toBe(true);
    expect(s.findings_by_severity_weekly).toHaveLength(6);
    expect(s.findings_by_severity_weekly.at(-1)).toEqual({
      week_start: '2026-11-30',
      CRITICAL: 0,
      WARNING: 0,
      SUGGESTION: 0,
    });
  });

  it('aggregates findings, rates, costs, skills and recent runs', () => {
    const s = buildAgentStats(
      agent,
      statsWindow(NOW, 7),
      emptyRaw({
        runTotals: { runs: 4, runsPrev: 1, costed: 2, costSum: 0.3, costedPrev: 1, costSumPrev: 0.5, avgDurationMs: 1500 },
        findingGroups: [
          { severity: 'CRITICAL', category: 'security', total: 2, accepted: 2, dismissed: 0 },
          { severity: 'WARNING', category: 'security', total: 3, accepted: 1, dismissed: 1 },
          { severity: 'SUGGESTION', category: 'style', total: 1, accepted: 0, dismissed: 1 },
          { severity: 'BOGUS', category: 'other', total: 0, accepted: 0, dismissed: 0 },
        ],
        runsPerDay: [{ day: '2026-12-01', count: 3 }],
        weeklySeverity: [
          { weekStart: '2026-11-30', severity: 'WARNING', count: 3 },
          { weekStart: '2026-01-05', severity: 'WARNING', count: 99 }, // outside the buckets: ignored
        ],
        tracedRuns: 4,
        skills: [
          { skillId: 's2', name: 'Two', runs: 1 },
          { skillId: 's1', name: 'One', runs: 3 },
        ],
        trend: [{ ranAt: new Date('2026-12-01T10:00:00Z'), findings: null }],
        recentRuns: [
          {
            runId: 'r1', ranAt: new Date('2026-12-01T10:00:00Z'), repoId: null, prNumber: null,
            tokensIn: null, tokensOut: 20, costUsd: null, findings: 2, source: 'ci', status: 'done',
          },
          {
            runId: 'r2', ranAt: new Date('2026-11-30T10:00:00Z'), repoId: 'repo', prNumber: 7,
            tokensIn: null, tokensOut: null, costUsd: 0.1, findings: null, source: 'local', status: 'failed',
          },
        ],
      }),
    );
    expect(s.findings_total).toBe(6);
    expect(s.accepted).toBe(3);
    expect(s.dismissed).toBe(2);
    expect(s.pending).toBe(1);
    expect(s.accept_rate).toBeCloseTo(0.6);
    expect(s.dismiss_rate).toBeCloseTo(0.4);
    expect(s.avg_findings_per_run).toBe(1.5);
    expect(s.total_cost_usd).toBeCloseTo(0.3);
    expect(s.avg_cost_usd).toBeCloseTo(0.15);
    expect(s.avg_cost_usd_prev).toBe(0.5);
    expect(s.avg_latency_ms).toBe(1500);
    expect(s.runs_prev).toBe(1);
    expect(s.findings_by_severity).toEqual({ CRITICAL: 2, WARNING: 3, SUGGESTION: 1 });
    expect(s.findings_by_category).toEqual([
      { category: 'security', count: 5 },
      { category: 'style', count: 1 },
    ]);
    expect(s.runs_per_day.find((p) => p.label === '2026-12-01')?.value).toBe(3);
    expect(s.findings_by_severity_weekly.at(-1)?.WARNING).toBe(3);
    expect(s.findings_by_severity_weekly.reduce((n, w) => n + w.WARNING, 0)).toBe(3);
    expect(s.skills_usage).toEqual([
      { skill_id: 's1', name: 'One', runs: 3, share: 0.75 },
      { skill_id: 's2', name: 'Two', runs: 1, share: 0.25 },
    ]);
    expect(s.trend).toEqual([{ label: '2026-12-01T10:00:00.000Z', value: 0 }]);
    expect(s.recent_runs[0]).toMatchObject({ tokens: 20, repo_id: null, pr_number: null, source: 'ci' });
    expect(s.recent_runs[1]).toMatchObject({ tokens: null, repo_id: 'repo', pr_number: 7, findings: null });
  });
});
