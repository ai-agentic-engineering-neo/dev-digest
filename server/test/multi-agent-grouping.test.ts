import { describe, it, expect } from 'vitest';
import type { AgentColumn, FindingRecord, Severity } from '@devdigest/shared';
import { groupFindings, overlaps } from '../src/modules/multi-agent/domain.js';
import { overlaps as evalOverlaps } from '../src/modules/eval/domain.js';

let seq = 0;
const finding = (
  file: string,
  start: number,
  end: number,
  over: Partial<FindingRecord> = {},
): FindingRecord => ({
  id: `f${seq++}`,
  review_id: 'r',
  severity: 'WARNING',
  category: 'bug',
  title: `T${seq}`,
  file,
  start_line: start,
  end_line: end,
  rationale: 'why',
  suggestion: null,
  confidence: 0.5,
  kind: 'finding',
  trifecta_components: null,
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

const col = (id: string, findings: FindingRecord[], status: AgentColumn['status'] = 'done'): AgentColumn => ({
  run_id: `run-${id}`,
  agent_id: id,
  agent_name: `Agent ${id}`,
  provider: null,
  model: null,
  status,
  error: null,
  verdict: null,
  score: null,
  summary: null,
  duration_ms: null,
  cost_usd: null,
  findings,
});

const sev = (s: Severity, start = 10, end = 12, over: Partial<FindingRecord> = {}) =>
  finding('a.ts', start, end, { severity: s, ...over });

describe('groupFindings', () => {
  it('groups overlapping ranges transitively and per file', () => {
    const groups = groupFindings([
      col('1', [finding('a.ts', 10, 12), finding('a.ts', 20, 20), finding('b.ts', 10, 12)]),
      col('2', [finding('a.ts', 12, 15)]),
    ]);
    expect(groups.map((g) => [g.file, g.line])).toHaveLength(3);
    const a = groups.find((g) => g.file === 'a.ts' && g.line === 10)!;
    expect(a.takes.map((t) => t.kind)).toEqual(['flagged', 'flagged']);
    expect(groups.filter((g) => g.file === 'a.ts')).toHaveLength(2);
    expect(groups.find((g) => g.file === 'b.ts')).toBeDefined();
  });

  it('chains 10-12, 12-15 and 15-18 into one group', () => {
    const groups = groupFindings([
      col('1', [finding('a.ts', 10, 12), finding('a.ts', 15, 18)]),
      col('2', [finding('a.ts', 12, 15)]),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.takes[0]!.findings).toHaveLength(2);
  });

  it('has one take per column in column order, with failed/cancelled/running/deleted kinds', () => {
    const groups = groupFindings([
      col('1', [sev('WARNING')]),
      col('2', []),
      col('3', [], 'failed'),
      col('4', [], 'cancelled'),
      col('5', [], 'running'),
      col('6', [], 'deleted'),
    ]);
    expect(groups[0]!.takes.map((t) => [t.agent_id, t.kind])).toEqual([
      ['1', 'flagged'],
      ['2', 'not_flagged'],
      ['3', 'failed'],
      ['4', 'cancelled'],
      ['5', 'running'],
      ['6', 'deleted'],
    ]);
  });

  it('a deleted column is deleted in every group, never not_flagged', () => {
    const groups = groupFindings([
      col('1', [sev('WARNING'), finding('z.ts', 1, 1)]),
      col('2', [], 'deleted'),
    ]);
    expect(groups).toHaveLength(2);
    for (const g of groups) expect(g.takes[1]!.kind).toBe('deleted');
  });

  it('a not_flagged take carries no note and no findings', () => {
    const [g] = groupFindings([col('1', [sev('WARNING')]), col('2', [])]);
    const take = g!.takes[1]!;
    expect(take).toEqual({
      agent_id: '2',
      agent_name: 'Agent 2',
      kind: 'not_flagged',
      severity: null,
      title: null,
      findings: [],
    });
    expect('note' in take).toBe(false);
  });

  it('a dismissed finding still counts as flagged and is marked', () => {
    const [g] = groupFindings([col('1', [sev('WARNING', 10, 12, { dismissed_at: '2026-01-01T00:00:00Z' })])]);
    expect(g!.takes[0]).toMatchObject({ kind: 'flagged' });
    expect(g!.takes[0]!.findings[0]!.dismissed).toBe(true);
  });

  it('conflict rule', () => {
    const conflictOf = (cols: AgentColumn[]) => groupFindings(cols)[0]!.conflict;
    expect(conflictOf([col('1', [sev('WARNING')]), col('2', [sev('WARNING')])])).toBe(false);
    expect(conflictOf([col('1', [sev('WARNING')]), col('2', [sev('CRITICAL')])])).toBe(true);
    expect(conflictOf([col('1', [sev('WARNING')]), col('2', [])])).toBe(true);
    expect(conflictOf([col('1', [sev('WARNING')])])).toBe(false);
    // a failed column is not a disagreement
    expect(conflictOf([col('1', [sev('WARNING')]), col('2', [], 'failed')])).toBe(false);
  });

  it('title is the most severe finding, ties by confidence then column order; line is the smallest start', () => {
    const [g] = groupFindings([
      col('1', [sev('WARNING', 14, 16, { title: 'low conf', confidence: 0.4 })]),
      col('2', [sev('WARNING', 12, 15, { title: 'high conf', confidence: 0.9 })]),
      col('3', [sev('SUGGESTION', 10, 12, { title: 'minor' })]),
    ]);
    expect(g).toMatchObject({ title: 'high conf', severity: 'WARNING', line: 10 });
    const [tie] = groupFindings([
      col('1', [sev('WARNING', 10, 12, { title: 'first', confidence: 0.5 })]),
      col('2', [sev('WARNING', 10, 12, { title: 'second', confidence: 0.5 })]),
    ]);
    expect(tie!.title).toBe('first');
  });

  it('orders conflicts first, then severity, then file, then line', () => {
    const groups = groupFindings([
      col('1', [
        finding('b.ts', 1, 1, { severity: 'CRITICAL', title: 'agree-crit' }),
        finding('c.ts', 5, 5, { severity: 'SUGGESTION', title: 'conflict-low' }),
        finding('a.ts', 9, 9, { severity: 'WARNING', title: 'agree-warn-a9' }),
        finding('a.ts', 2, 2, { severity: 'WARNING', title: 'agree-warn-a2' }),
      ]),
      col('2', [
        finding('b.ts', 1, 1, { severity: 'CRITICAL' }),
        finding('a.ts', 9, 9, { severity: 'WARNING' }),
        finding('a.ts', 2, 2, { severity: 'WARNING' }),
      ]),
    ]);
    expect(groups.map((g) => g.title)).toEqual(['conflict-low', 'agree-crit', 'agree-warn-a2', 'agree-warn-a9']);
  });

  it('is a pure function of its input: equal input, equal output, no mutation', () => {
    const cols = [col('1', [sev('WARNING')]), col('2', [])];
    const snapshot = JSON.stringify(cols);
    expect(groupFindings(cols)).toEqual(groupFindings(cols));
    expect(JSON.stringify(cols)).toBe(snapshot);
  });
});

describe('overlaps copy', () => {
  it('equals the eval module overlaps on a table of cases', () => {
    const cases: [Parameters<typeof overlaps>[0], Parameters<typeof overlaps>[1]][] = [
      [{ file: 'a', start_line: 1, end_line: 3 }, { file: 'a', start_line: 3, end_line: 5 }],
      [{ file: 'a', start_line: 1, end_line: 3 }, { file: 'a', start_line: 4, end_line: 5 }],
      [{ file: 'a', start_line: 7 }, { file: 'a', start_line: 7 }],
      [{ file: 'a', start_line: 7 }, { file: 'a', start_line: 8, end_line: 9 }],
      [{ file: 'a', start_line: 1, end_line: 3 }, { file: 'b', start_line: 1, end_line: 3 }],
    ];
    for (const [x, y] of cases) expect(overlaps(x, y)).toBe(evalOverlaps(x, y));
  });
});
