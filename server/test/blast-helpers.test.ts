/**
 * Blast radius — pure mapping (OA-D1): flat repo-intel callers → the grouped,
 * capped, ordered `BlastRadiusResponse`; plus the prior-PRs helpers. No I/O.
 */
import { describe, it, expect } from 'vitest';
import { BlastRadius, BlastRadiusResponse, type PrFileTouch } from '@devdigest/shared';
import {
  blastSummary,
  buildPrHistory,
  changedPaths,
  pickHistoryPaths,
  toBlastRadius,
} from '../src/modules/blast/helpers.js';
import type { BlastIndexView, BlastLimits } from '../src/modules/blast/types.js';

const LIMITS: BlastLimits = { maxCallersPerSymbol: 20, maxDepth: 2 };

type Caller = BlastIndexView['callers'][number];
const caller = (o: Partial<Caller> & Pick<Caller, 'file' | 'viaSymbol'>): Caller => ({
  symbol: 'fn',
  via: o.viaSymbol,
  depth: 1,
  line: 1,
  rank: 0.1,
  ...o,
});

const view = (o: Partial<BlastIndexView>): BlastIndexView => ({
  changedSymbols: [],
  callers: [],
  impactedEndpoints: [],
  degraded: false,
  ...o,
});

describe('toBlastRadius', () => {
  it('groups callers by viaSymbol keeping depth/via, counts indirect, reports max_depth, and satisfies both contracts', () => {
    const out = toBlastRadius(
      view({
        changedSymbols: [
          { file: 'src/lib.ts', name: 'alpha', kind: 'function' },
          { file: 'src/lib.ts', name: 'beta', kind: 'function' },
        ],
        callers: [
          caller({ file: 'src/a.ts', symbol: 'handleA', viaSymbol: 'alpha', line: 10 }),
          caller({ file: 'src/b.ts', symbol: 'runB', viaSymbol: 'alpha', via: 'handleA', depth: 2, line: 20 }),
          caller({ file: 'src/c.ts', symbol: 'useBeta', viaSymbol: 'beta', line: 5 }),
        ],
        indexedSha: 'abc123',
      }),
      LIMITS,
    );
    expect(BlastRadiusResponse.parse(out)).toEqual(out);
    expect(BlastRadius.safeParse(out).success).toBe(true);
    const alpha = out.downstream.find((d) => d.symbol === 'alpha')!;
    expect(alpha.callers).toEqual([
      { name: 'handleA', file: 'src/a.ts', line: 10, depth: 1, via: 'alpha' },
      { name: 'runB', file: 'src/b.ts', line: 20, depth: 2, via: 'handleA' },
    ]);
    expect(out.stats).toMatchObject({ symbols: 2, callers: 3, indirect_callers: 1 });
    expect(out.max_depth).toBe(2);
    expect(out.max_callers_per_symbol).toBe(20);
    expect(out.ref).toBe('abc123');
  });

  it('drops callers from the declaring file and callers deeper than maxDepth', () => {
    const out = toBlastRadius(
      view({
        changedSymbols: [{ file: 'src/lib.ts', name: 'alpha', kind: 'function' }],
        callers: [
          caller({ file: 'src/lib.ts', viaSymbol: 'alpha' }),
          caller({ file: 'src/x.ts', viaSymbol: 'alpha', depth: 3, via: 'q' }),
          caller({ file: 'src/ok.ts', viaSymbol: 'alpha' }),
        ],
      }),
      LIMITS,
    );
    expect(out.downstream[0]!.callers.map((c) => c.file)).toEqual(['src/ok.ts']);
  });

  it('caps each group at maxCallersPerSymbol across depths, direct callers first', () => {
    const direct = Array.from({ length: 3 }, (_, i) => caller({ file: `src/d${i}.ts`, viaSymbol: 'alpha', rank: 0.1 }));
    const indirect = Array.from({ length: 3 }, (_, i) =>
      caller({ file: `src/i${i}.ts`, viaSymbol: 'alpha', depth: 2, via: 'fn', rank: 0.9 }),
    );
    const out = toBlastRadius(
      view({ changedSymbols: [{ file: 'src/lib.ts', name: 'alpha', kind: 'function' }], callers: [...indirect, ...direct] }),
      { maxCallersPerSymbol: 4, maxDepth: 2 },
    );
    const kept = out.downstream[0]!.callers;
    expect(kept).toHaveLength(4);
    expect(kept.filter((c) => c.depth === 1)).toHaveLength(3);
    expect(out.max_callers_per_symbol).toBe(4);
  });

  it('attributes endpoints/crons from factsByFile of caller files at every depth; facts_by_file lists only kept files with facts', () => {
    const out = toBlastRadius(
      view({
        changedSymbols: [{ file: 'src/lib.ts', name: 'alpha', kind: 'function' }],
        callers: [
          caller({ file: 'src/svc.ts', viaSymbol: 'alpha' }),
          caller({ file: 'src/routes.ts', viaSymbol: 'alpha', depth: 2, via: 'fn' }),
        ],
        factsByFile: {
          'src/svc.ts': { endpoints: [], crons: ['0 * * * *'] },
          'src/routes.ts': { endpoints: ['GET /pulls'], crons: [] },
          'src/unrelated.ts': { endpoints: ['GET /nope'], crons: [] },
        },
      }),
      LIMITS,
    );
    expect(out.downstream[0]!.endpoints_affected).toEqual(['GET /pulls']);
    expect(out.downstream[0]!.crons_affected).toEqual(['0 * * * *']);
    expect(Object.keys(out.facts_by_file).sort()).toEqual(['src/routes.ts', 'src/svc.ts']);
    expect(out.stats).toMatchObject({ endpoints: 1, crons: 1 });
  });

  it('counts a shared endpoint once in stats and orders symbols by rank desc', () => {
    const out = toBlastRadius(
      view({
        changedSymbols: [
          { file: 'src/lib.ts', name: 'low', kind: 'function' },
          { file: 'src/lib.ts', name: 'high', kind: 'function' },
        ],
        callers: [
          caller({ file: 'src/r1.ts', viaSymbol: 'low', rank: 0.1 }),
          caller({ file: 'src/r2.ts', viaSymbol: 'high', rank: 0.8 }),
        ],
        factsByFile: {
          'src/r1.ts': { endpoints: ['GET /x'], crons: [] },
          'src/r2.ts': { endpoints: ['GET /x'], crons: [] },
        },
      }),
      LIMITS,
    );
    expect(out.downstream.map((d) => d.symbol)).toEqual(['high', 'low']);
    expect(out.stats.endpoints).toBe(1);
  });

  it('passes degraded/reason through and defaults a missing reason to no_data; healthy has reason null', () => {
    const ok = toBlastRadius(view({}), LIMITS);
    expect(ok).toMatchObject({ degraded: false, reason: null, ref: null });
    expect(toBlastRadius(view({ degraded: true, reason: 'index_partial' }), LIMITS)).toMatchObject({
      degraded: true,
      reason: 'index_partial',
    });
    expect(toBlastRadius(view({ degraded: true }), LIMITS).reason).toBe('no_data');
  });
});

describe('blastSummary', () => {
  const stats = { symbols: 1, callers: 1, indirect_callers: 0, endpoints: 1, crons: 0 };
  it('uses singular at 1, plural otherwise, adds indirect and degraded suffixes', () => {
    expect(blastSummary(stats, null)).toBe('1 symbol changed → 1 caller, 1 endpoint, 0 crons');
    expect(blastSummary({ ...stats, symbols: 2, callers: 4, indirect_callers: 3 }, 'flag_off')).toBe(
      '2 symbols changed → 4 callers (3 indirect), 1 endpoint, 0 crons (index degraded: flag_off)',
    );
  });
});

describe('changedPaths / pickHistoryPaths', () => {
  it('changedPaths de-duplicates keeping order', () => {
    expect(changedPaths([{ path: 'b' }, { path: 'a' }, { path: 'b' }])).toEqual(['b', 'a']);
  });
  it('pickHistoryPaths takes the biggest churn first, ties by path, capped', () => {
    const files = [
      { path: 'z.ts', additions: 1, deletions: 1 },
      { path: 'a.ts', additions: 1, deletions: 1 },
      { path: 'big.ts', additions: 50, deletions: 5 },
    ];
    expect(pickHistoryPaths(files, 2)).toEqual(['big.ts', 'a.ts']);
  });
});

describe('buildPrHistory', () => {
  const touch = (number: number, path: string, mergedAt: string): PrFileTouch => ({
    number,
    title: `PR ${number}`,
    mergedAt,
    author: 'dev',
    path,
  });
  it('drops the current PR, groups by PR, sorts by overlap then recency and caps', () => {
    const out = buildPrHistory(
      [
        touch(1, 'b.ts', '2026-01-01T00:00:00Z'),
        touch(1, 'a.ts', '2026-01-01T00:00:00Z'),
        touch(2, 'a.ts', '2026-03-01T00:00:00Z'),
        touch(3, 'a.ts', '2026-02-01T00:00:00Z'),
        touch(99, 'a.ts', '2026-04-01T00:00:00Z'),
      ],
      99,
      2,
    );
    expect(out.history.map((h) => h.pr_number)).toEqual([1, 2]);
    expect(out.history[0]!.files_overlap).toEqual(['a.ts', 'b.ts']);
    expect(out.history[0]!.notes).toBe('');
  });
});
