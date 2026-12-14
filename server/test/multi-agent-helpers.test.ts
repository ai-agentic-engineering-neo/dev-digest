import { describe, it, expect } from 'vitest';
import type { AgentColumn } from '@devdigest/shared';
import {
  buildLocations,
  deriveGroupStatus,
  duplicatesGrouped,
  groupColumns,
  isConflict,
  median,
  toEstimate,
  totals,
} from '../src/modules/reviews/multi-agent-helpers.js';

function finding(id: string, over: Partial<AgentColumn['findings'][number]> = {}): AgentColumn['findings'][number] {
  return {
    id,
    severity: 'WARNING',
    category: 'bug',
    title: `Title ${id}`,
    file: 'a.ts',
    start_line: 10,
    end_line: 12,
    rationale: 'r',
    suggestion: null,
    confidence: 0.8,
    kind: 'finding',
    trifecta_components: null,
    evidence: null,
    review_id: 'rv',
    accepted_at: null,
    dismissed_at: null,
    ...over,
  } as never;
}

function column(
  i: number,
  status: AgentColumn['status'],
  findings: AgentColumn['findings'] = [],
  over: Partial<AgentColumn> = {},
): AgentColumn {
  return {
    run_id: `run-${i}`,
    agent_id: `agent-${i}`,
    agent_name: `Agent ${i}`,
    provider: 'openai',
    model: 'm',
    status,
    error: null,
    verdict: null,
    score: null,
    summary: null,
    duration_ms: null,
    cost_usd: null,
    started_at: null,
    finished_at: null,
    findings,
    ...over,
  };
}

describe('deriveGroupStatus', () => {
  it.each([
    [['queued', 'done'], 'running'],
    [['running', 'failed'], 'running'],
    [['done', 'done'], 'done'],
    [['done', 'failed'], 'partial'],
    [['done', 'cancelled'], 'partial'],
    [['failed', 'failed'], 'failed'],
    [['failed', 'cancelled'], 'cancelled'],
    [['cancelled', 'cancelled'], 'cancelled'],
  ])('%j -> %s', (statuses, expected) => {
    // Expect: the status follows the spec's derivation table.
    expect(deriveGroupStatus(statuses)).toBe(expected);
  });
});

describe('totals', () => {
  const ranAt = new Date('2026-01-01T00:00:00Z');

  it('runs to now while an agent is unfinished and sums only known costs', () => {
    const cols = [
      column(1, 'running'),
      column(2, 'done', [], { cost_usd: 0.5, finished_at: '2026-01-01T00:00:10Z' }),
    ];
    // Expect: 30 s elapsed to the injected now; the single known cost.
    expect(totals(ranAt, cols, new Date('2026-01-01T00:00:30Z'))).toEqual({
      total_duration_ms: 30_000,
      total_cost_usd: 0.5,
    });
  });

  it('ends at the last finish and has null cost when none is known', () => {
    const cols = [
      column(1, 'done', [], { finished_at: '2026-01-01T00:00:10Z' }),
      column(2, 'failed', [], { finished_at: '2026-01-01T00:00:20Z' }),
    ];
    // Expect: duration to the latest end; null cost.
    expect(totals(ranAt, cols, new Date('2026-02-01T00:00:00Z'))).toEqual({
      total_duration_ms: 20_000,
      total_cost_usd: null,
    });
  });
});

describe('locations', () => {
  it('builds one take per run agent; did not flag / did not run / pending by status', () => {
    const cols = [
      column(1, 'done', [finding('f1', { severity: 'CRITICAL' })]),
      column(2, 'done'),
      column(3, 'failed'),
      column(4, 'running'),
    ];
    const { groups, singles } = groupColumns(cols);
    const [loc] = buildLocations(groups, singles, cols);
    // Expect: takes in selection order with the right verdicts, and a conflict (flagged vs missed).
    expect(loc!.takes.map((t) => t.verdict)).toEqual(['CRITICAL', 'ignored', 'did_not_run', 'pending']);
    expect(loc!.takes[0]!.note).toBe('Title f1');
    expect(loc!.takes[1]!.note).toBe('');
    expect(loc!.conflict).toBe(true);
  });

  it('groups similar findings of two agents into one location; same severity is no conflict', () => {
    const cols = [
      column(1, 'done', [finding('f1', { title: 'null deref in parser' })]),
      column(2, 'done', [finding('f2', { title: 'null deref in parser' })]),
    ];
    const { groups, singles } = groupColumns(cols);
    const locs = buildLocations(groups, singles, cols);
    // Expect: one grouped location, one duplicate folded, no conflict.
    expect(locs).toHaveLength(1);
    expect(duplicatesGrouped(groups)).toBe(1);
    expect(locs[0]!.conflict).toBe(false);
  });

  it("flags different severities as a conflict and takes an agent's highest severity", () => {
    const cols = [
      column(1, 'done', [
        finding('f1', { severity: 'SUGGESTION', title: 'same issue' }),
        finding('f1b', { severity: 'CRITICAL', title: 'same issue' }),
      ]),
      column(2, 'done', [finding('f2', { severity: 'WARNING', title: 'same issue' })]),
    ];
    const { groups, singles } = groupColumns(cols);
    const [loc] = buildLocations(groups, singles, cols);
    // Expect: agent 1 takes CRITICAL; severities differ so it is a conflict.
    expect(loc!.takes.map((t) => t.verdict)).toEqual(['CRITICAL', 'WARNING']);
    expect(loc!.conflict).toBe(true);
  });

  it('does not count pending or did-not-run agents as disagreement', () => {
    // Expect: flagged by the only done agent, others unfinished -> no conflict.
    expect(
      isConflict([
        { run_id: 'a', agent_id: null, persona: 'a', verdict: 'WARNING', note: '' },
        { run_id: 'b', agent_id: null, persona: 'b', verdict: 'pending', note: '' },
        { run_id: 'c', agent_id: null, persona: 'c', verdict: 'did_not_run', note: '' },
      ]),
    ).toBe(false);
  });
});

describe('median / toEstimate', () => {
  it('median of odd, even and empty lists', () => {
    // Expect: middle value, mean of the middle two, null.
    expect([median([3, 1, 2]), median([4, 1, 2, 3]), median([])]).toEqual([2, 2.5, null]);
  });

  it('ignores null costs and reports no estimate for no runs', () => {
    // Expect: duration over all, cost over the known ones, sample size = runs.
    expect(
      toEstimate('a', [
        { durationMs: 1000, costUsd: null },
        { durationMs: 3000, costUsd: 0.2 },
      ]),
    ).toEqual({ agent_id: 'a', duration_ms: 2000, cost_usd: 0.2, sample_size: 2 });
    expect(toEstimate('a', [])).toEqual({ agent_id: 'a', duration_ms: null, cost_usd: null, sample_size: 0 });
  });
});
