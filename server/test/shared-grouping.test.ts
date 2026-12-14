import { describe, it, expect } from 'vitest';
import {
  areSimilar,
  groupFindings,
  normalizePath,
  titleJaccard,
  titleWords,
  type GroupableFinding,
} from '@devdigest/shared';

let seq = 0;
function mk(over: Partial<GroupableFinding> & { id: string }): GroupableFinding {
  seq++;
  return {
    run_id: `run-${over.agent_order ?? 0}`,
    agent_id: `agent-${over.agent_order ?? 0}`,
    agent_name: `Agent ${over.agent_order ?? 0}`,
    agent_order: 0,
    file: 'src/a.ts',
    start_line: 10,
    end_line: 10,
    category: 'bug',
    title: `Title ${seq}`,
    severity: 'WARNING',
    confidence: 0.5,
    rationale: 'r',
    suggestion: null,
    ...over,
  };
}

describe('shared grouping', () => {
  it('normalizes ./ and backslashes', () => {
    // Leading ./ is removed and backslashes become slashes.
    expect(normalizePath('./src\\a.ts')).toBe('src/a.ts');
    // Paths differing only that way are similar.
    const a = mk({ id: 'a', agent_order: 0, file: './src/a.ts' });
    const b = mk({ id: 'b', agent_order: 1, file: 'src\\a.ts' });
    expect(areSimilar(a, b)).toBe(true);
  });

  it('treats line ranges as inclusive when checking overlap', () => {
    const a = mk({ id: 'a', agent_order: 0, start_line: 1, end_line: 5 });
    // Touching at the boundary line overlaps.
    expect(areSimilar(a, mk({ id: 'b', agent_order: 1, start_line: 5, end_line: 9 }))).toBe(true);
    // One line past the end does not.
    expect(areSimilar(a, mk({ id: 'c', agent_order: 1, start_line: 6, end_line: 9 }))).toBe(false);
  });

  it('matches on equal category OR title Jaccard >= 0.5', () => {
    const a = mk({ id: 'a', agent_order: 0, category: 'bug', title: 'missing retry header' });
    // Different category, no shared words: not similar.
    expect(areSimilar(a, mk({ id: 'b', agent_order: 1, category: 'style', title: 'rename variable' }))).toBe(false);
    // Different category, Jaccard 2/3 >= 0.5: similar.
    expect(areSimilar(a, mk({ id: 'c', agent_order: 1, category: 'style', title: 'Missing Retry' }))).toBe(true);
    // Same category with unrelated titles: similar.
    expect(areSimilar(a, mk({ id: 'd', agent_order: 1, category: 'bug', title: 'zzz' }))).toBe(true);
    // Word-set overlap below the threshold is 0.2.
    expect(titleJaccard(titleWords('a b c'), titleWords('a x y'))).toBeCloseTo(0.2);
  });

  it('decides by file, line and category when a title has no words', () => {
    const a = mk({ id: 'a', agent_order: 0, title: '!!!', category: 'bug' });
    // Empty title word set: Jaccard is 0, category decides.
    expect(areSimilar(a, mk({ id: 'b', agent_order: 1, title: '', category: 'bug' }))).toBe(true);
    expect(areSimilar(a, mk({ id: 'c', agent_order: 1, title: '', category: 'perf' }))).toBe(false);
  });

  it('never makes two findings of the same run directly similar', () => {
    const a = mk({ id: 'a', run_id: 'r1', agent_order: 0, title: 'same' });
    const b = mk({ id: 'b', run_id: 'r1', agent_order: 0, title: 'same' });
    // Same run: not similar, so both stay singles.
    expect(areSimilar(a, b)).toBe(false);
    const res = groupFindings([a, b]);
    expect(res.groups).toHaveLength(0);
    expect(res.singles).toHaveLength(2);
  });

  it('groups transitively', () => {
    // A~B (lines 1-3 / 3-6) and B~C (3-6 / 6-8) but A and C do not overlap.
    const a = mk({ id: 'a', agent_order: 0, start_line: 1, end_line: 3 });
    const b = mk({ id: 'b', agent_order: 1, start_line: 3, end_line: 6 });
    const c = mk({ id: 'c', agent_order: 2, start_line: 6, end_line: 8 });
    const res = groupFindings([a, b, c]);
    // One group of all three, no singles.
    expect(res.groups).toHaveLength(1);
    expect(res.groups[0]!.members.map((m) => m.finding_id).sort()).toEqual(['a', 'b', 'c']);
    expect(res.singles).toHaveLength(0);
  });

  it('is stable under input permutations', () => {
    const fs = [
      mk({ id: 'a', agent_order: 0, severity: 'SUGGESTION', start_line: 1, end_line: 3 }),
      mk({ id: 'b', agent_order: 1, severity: 'CRITICAL', start_line: 3, end_line: 6 }),
      mk({ id: 'c', agent_order: 2, start_line: 50, end_line: 50, file: 'src/z.ts' }),
      mk({ id: 'd', agent_order: 0, start_line: 70, end_line: 70, file: 'src/y.ts' }),
      mk({ id: 'e', agent_order: 2, severity: 'WARNING', start_line: 2, end_line: 2 }),
    ];
    const base = JSON.stringify(groupFindings(fs));
    const perms = [
      [...fs].reverse(),
      [fs[2]!, fs[4]!, fs[0]!, fs[3]!, fs[1]!],
      [fs[1]!, fs[0]!, fs[4]!, fs[2]!, fs[3]!],
    ];
    for (const p of perms) {
      // Identical groups, member order and singles for every permutation.
      expect(JSON.stringify(groupFindings(p))).toBe(base);
    }
  });

  it('picks the representative by severity, then confidence, then agent order', () => {
    const mkPair = (x: Partial<GroupableFinding>, y: Partial<GroupableFinding>) =>
      groupFindings([mk({ id: 'x', agent_order: 1, ...x }), mk({ id: 'y', agent_order: 0, ...y })]).groups[0]!;
    // Highest severity wins even with lower confidence.
    expect(
      mkPair({ severity: 'CRITICAL', confidence: 0.1 }, { severity: 'WARNING', confidence: 0.9 })
        .representative_finding_id,
    ).toBe('x');
    // Same severity: higher confidence wins.
    expect(mkPair({ confidence: 0.9 }, { confidence: 0.2 }).representative_finding_id).toBe('x');
    // Full tie: earliest agent in selection order wins.
    const g = mkPair({}, {});
    expect(g.representative_finding_id).toBe('y');
    // The group takes its severity and location from the representative.
    expect(g.severity).toBe('WARNING');
    expect(g.file).toBe('src/a.ts');
  });

  it('keeps the original findings unchanged inside members', () => {
    const a = mk({ id: 'a', agent_order: 0, rationale: 'why', suggestion: 'fix' });
    const b = mk({ id: 'b', agent_order: 1 });
    const m = groupFindings([a, b]).groups[0]!.members[0]!;
    // Member exposes the original fields.
    expect(m).toMatchObject({
      finding_id: 'a',
      agent_id: 'agent-0',
      agent_name: 'Agent 0',
      run_id: 'run-0',
      severity: 'WARNING',
      confidence: 0.5,
      rationale: 'why',
      suggestion: 'fix',
    });
  });

  it('orders groups by severity, then file, then line', () => {
    const pair = (id: string, file: string, line: number, severity: GroupableFinding['severity']) => [
      mk({ id: `${id}1`, agent_order: 0, file, start_line: line, end_line: line, severity }),
      mk({ id: `${id}2`, agent_order: 1, file, start_line: line, end_line: line, severity }),
    ];
    const res = groupFindings([
      ...pair('w', 'b.ts', 1, 'WARNING'),
      ...pair('c', 'z.ts', 9, 'CRITICAL'),
      ...pair('v', 'a.ts', 1, 'WARNING'),
    ]);
    // CRITICAL first, then warnings by file.
    expect(res.groups.map((g) => g.file)).toEqual(['z.ts', 'a.ts', 'b.ts']);
  });

  it('groups 500 findings in under 100 ms', () => {
    const fs: GroupableFinding[] = [];
    for (let i = 0; i < 500; i++) {
      fs.push(
        mk({
          id: `f${i}`,
          agent_order: i % 10,
          run_id: `run-${i % 10}`,
          file: `src/f${i % 50}.ts`,
          start_line: i,
          end_line: i + 2,
          category: i % 2 ? 'bug' : 'perf',
          title: `finding ${i}`,
        }),
      );
    }
    const t0 = performance.now();
    const res = groupFindings(fs);
    const elapsed = performance.now() - t0;
    // Every finding lands in exactly one group or in singles.
    expect(res.groups.reduce((n, g) => n + g.members.length, 0) + res.singles.length).toBe(500);
    // Fast enough for the read path (NFR budget).
    expect(elapsed).toBeLessThan(100);
  });
});
