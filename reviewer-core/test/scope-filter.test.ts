/** Scope filter (M3): decisions D-A (security never filtered) and D-B (one collapsed serious signal). */
import { describe, it, expect } from 'vitest';
import type { Finding } from '@devdigest/shared';
import { applyScopeFilter, SCOPE_DROP_REASON } from '../src/index.js';

let n = 0;
function f(over: Partial<Finding>): Finding {
  n += 1;
  return {
    id: `f${n}`,
    severity: 'WARNING',
    category: 'style',
    title: `finding ${n}`,
    file: 'src/a.ts',
    start_line: n,
    end_line: n,
    rationale: 'r',
    confidence: 0.5,
    kind: 'finding',
    ...over,
  };
}

describe('applyScopeFilter', () => {
  it('apply=false only tags: every finding kept unchanged', () => {
    const list = [f({ scope: 'out', severity: 'SUGGESTION' }), f({ scope: 'in' })];
    const res = applyScopeFilter(list, { apply: false });
    expect(res.kept).toEqual(list);
    expect(res.dropped).toEqual([]);
    expect(res.collapsed).toEqual([]);
  });

  it('keeps in-scope and untagged findings', () => {
    const list = [f({ scope: 'in', severity: 'SUGGESTION' }), f({ scope: null }), f({})];
    expect(applyScopeFilter(list, { apply: true }).kept).toEqual(list);
  });

  it('drops out-of-scope SUGGESTION and non-bug WARNING', () => {
    const sugg = f({ scope: 'out', severity: 'SUGGESTION', category: 'bug' });
    const perf = f({ scope: 'out', severity: 'WARNING', category: 'perf' });
    const keep = f({ scope: 'in' });
    const res = applyScopeFilter([sugg, perf, keep], { apply: true });
    expect(res.kept).toEqual([keep]);
    expect(res.dropped).toEqual([
      { finding: sugg, reason: SCOPE_DROP_REASON },
      { finding: perf, reason: SCOPE_DROP_REASON },
    ]);
  });

  it('D-A: security-class findings are never dropped or collapsed', () => {
    const sec = f({ scope: 'out', severity: 'SUGGESTION', category: 'security' });
    const leak = f({ scope: 'out', severity: 'CRITICAL', category: 'bug', kind: 'secret_leak' });
    const trifecta = f({ scope: 'out', severity: 'WARNING', category: 'perf', kind: 'lethal_trifecta' });
    const crit = f({ scope: 'out', severity: 'CRITICAL', category: 'bug' });
    const res = applyScopeFilter([sec, leak, trifecta, crit], { apply: true });
    expect(res.kept).toEqual([sec, leak, trifecta, crit]);
    expect(res.dropped).toEqual([]);
    expect(res.collapsed).toEqual([]);
  });

  it('D-B: out-of-scope serious findings collapse into ONE signal (most severe, then confidence)', () => {
    const warnBug = f({ scope: 'out', severity: 'WARNING', category: 'bug', confidence: 0.99, title: 'race' });
    const critLow = f({ scope: 'out', severity: 'CRITICAL', category: 'perf', confidence: 0.4, title: 'oom' });
    const critHigh = f({ scope: 'out', severity: 'CRITICAL', category: 'test', confidence: 0.9, title: 'crash', file: 'src/b.ts', start_line: 7 });
    const res = applyScopeFilter([warnBug, critLow, critHigh], { apply: true });

    expect(res.kept).toHaveLength(1);
    const signal = res.kept[0]!;
    expect(signal.id).toBe(critHigh.id);
    expect(signal.severity).toBe('CRITICAL');
    expect(signal.rationale).toContain('+2 more out-of-scope issue(s): oom (src/a.ts:');
    expect(signal.rationale).toContain('race (src/a.ts:');
    expect(res.collapsed.map((x) => x.id)).toEqual([critLow.id, warnBug.id]);
    expect(res.dropped).toEqual([]);
    // input not mutated
    expect(critHigh.rationale).toBe('r');
  });

  it('D-B: a single out-of-scope serious finding is kept as is (no note)', () => {
    const warnBug = f({ scope: 'out', severity: 'WARNING', category: 'bug' });
    const res = applyScopeFilter([warnBug], { apply: true });
    expect(res.kept).toEqual([warnBug]);
    expect(res.collapsed).toEqual([]);
  });

  it('keeps input order, with the signal at its own position', () => {
    const a = f({ scope: 'in' });
    const out1 = f({ scope: 'out', severity: 'CRITICAL', category: 'bug', confidence: 0.2 });
    const b = f({ scope: 'in' });
    const out2 = f({ scope: 'out', severity: 'CRITICAL', category: 'bug', confidence: 0.8 });
    const res = applyScopeFilter([a, out1, b, out2], { apply: true });
    expect(res.kept.map((x) => x.id)).toEqual([a.id, b.id, out2.id]);
  });

  it('caps the names listed in the note', () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      f({ scope: 'out', severity: 'CRITICAL', category: 'bug', confidence: 0.9 - i * 0.05 }),
    );
    const res = applyScopeFilter(many, { apply: true });
    expect(res.kept[0]!.rationale).toContain('+7 more out-of-scope issue(s)');
    expect(res.kept[0]!.rationale).toContain('… and 2 more');
  });
});
