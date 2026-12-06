/**
 * Blast domain ring: the pure mapper from the repo-intel flat answer (callers carry `viaSymbol`)
 * to the per-symbol `downstream` groups, and the summary line. No ports, no I/O.
 *
 * Shapes assumed from the plan (step 5): `mapBlast(flat) -> { changedSymbols, downstream,
 * summary, degraded, reason?, indexedSha? }`, a group is `{ symbol, callers: [{ name, file, line }],
 * endpoints, crons }`, and `formatBlastSummary({ symbols, callers, endpoints, crons })`.
 */
import { describe, it, expect } from 'vitest';
import {
  formatBlastSummary,
  mapBlast,
  type FlatBlast,
} from '../src/modules/blast/domain/blast-map.js';

const sym = (file: string, name: string, kind = 'function') => ({ file, name, kind });
const call = (file: string, symbol: string, viaSymbol: string, line: number, rank = 1) => ({
  file,
  symbol,
  viaSymbol,
  line,
  rank,
});

/** 3 changed symbols, 5 callers, 2 distinct endpoints (one shared), 1 cron. */
const FLAT: FlatBlast = {
  changedSymbols: [
    sym('src/helpers.ts', 'helper'),
    sym('src/helpers.ts', 'other'),
    sym('src/lonely.ts', 'lonely'),
  ],
  callers: [
    call('src/a.ts', 'runA', 'helper', 10, 9),
    call('src/b.ts', 'runB', 'helper', 20, 8),
    call('src/a.ts', 'runA', 'other', 11, 7),
    call('src/c.ts', 'runC', 'other', 30, 6),
    call('src/d.ts', 'runD', 'other', 40, 5),
  ],
  impactedEndpoints: ['GET /x', 'POST /y'],
  factsByFile: {
    'src/a.ts': { endpoints: ['GET /x'], crons: ['nightly'] },
    'src/b.ts': { endpoints: ['GET /x', 'POST /y'], crons: [] },
    'src/c.ts': { endpoints: [], crons: [] },
  },
  degraded: false,
  indexedSha: 'abc',
};

describe('blast domain: mapBlast', () => {
  it('groups callers by viaSymbol in facade order and names each caller by its enclosing symbol', () => {
    const map = mapBlast(FLAT);

    expect(map.downstream.map((g) => g.symbol)).toEqual(['helper', 'other']);
    expect(map.downstream[0]!.callers).toEqual([
      { name: 'runA', file: 'src/a.ts', line: 10 },
      { name: 'runB', file: 'src/b.ts', line: 20 },
    ]);
    expect(map.downstream[1]!.callers).toEqual([
      { name: 'runA', file: 'src/a.ts', line: 11 },
      { name: 'runC', file: 'src/c.ts', line: 30 },
      { name: 'runD', file: 'src/d.ts', line: 40 },
    ]);
  });

  it('keeps the order in which the facade first mentions each symbol', () => {
    const map = mapBlast({
      ...FLAT,
      callers: [
        // AC-B2: groups are sorted by rank, so the ranks descend in facade order here and the
        // order of first mention is still what the test shows (ranks were all 1 before B).
        call('src/a.ts', 'runA', 'other', 1, 3),
        call('src/b.ts', 'runB', 'helper', 2, 2),
        call('src/c.ts', 'runC', 'other', 3, 1),
      ],
    });
    expect(map.downstream.map((g) => g.symbol)).toEqual(['other', 'helper']);
    expect(map.downstream[0]!.callers.map((c) => c.file)).toEqual(['src/a.ts', 'src/c.ts']);
  });

  it("drops a caller from the symbol's own declaration file, also when the name is declared in two changed files", () => {
    const map = mapBlast({
      changedSymbols: [sym('src/one.ts', 'shared'), sym('src/two.ts', 'shared')],
      callers: [
        call('src/one.ts', 'insideOne', 'shared', 5),
        call('src/two.ts', 'insideTwo', 'shared', 6),
        call('src/outside.ts', 'outside', 'shared', 7),
      ],
      impactedEndpoints: [],
      factsByFile: {
        'src/one.ts': { endpoints: ['GET /leak'], crons: ['leak-cron'] },
        'src/outside.ts': { endpoints: ['GET /ok'], crons: [] },
      },
    });

    expect(map.downstream).toHaveLength(1);
    expect(map.downstream[0]!.callers).toEqual([{ name: 'outside', file: 'src/outside.ts', line: 7 }]);
    // The excluded file contributes no facts either.
    expect(map.downstream[0]!.endpoints).toEqual(['GET /ok']);
    expect(map.downstream[0]!.crons).toEqual([]);
  });

  it('leaves a symbol out of downstream when only its own file calls it, but keeps it in changedSymbols', () => {
    const map = mapBlast({
      changedSymbols: [sym('src/solo.ts', 'solo')],
      callers: [call('src/solo.ts', 'selfCall', 'solo', 3)],
      impactedEndpoints: [],
    });
    expect(map.downstream).toEqual([]);
    expect(map.changedSymbols).toEqual([sym('src/solo.ts', 'solo')]);
  });

  it('collapses duplicate (file, line) pairs of one symbol to a single caller', () => {
    const map = mapBlast({
      changedSymbols: [sym('src/h.ts', 'helper')],
      callers: [
        call('src/a.ts', 'first', 'helper', 10),
        call('src/a.ts', 'second', 'helper', 10),
        call('src/a.ts', 'third', 'helper', 11),
      ],
      impactedEndpoints: [],
    });
    expect(map.downstream[0]!.callers).toEqual([
      { name: 'first', file: 'src/a.ts', line: 10 },
      { name: 'third', file: 'src/a.ts', line: 11 },
    ]);
  });

  it('keeps the same (file, line) under two different symbols', () => {
    const map = mapBlast({
      changedSymbols: [sym('src/h.ts', 'one'), sym('src/h.ts', 'two')],
      callers: [call('src/a.ts', 'run', 'one', 10), call('src/a.ts', 'run', 'two', 10)],
      impactedEndpoints: [],
    });
    expect(map.downstream.map((g) => g.callers.length)).toEqual([1, 1]);
  });

  it("gives each group the unique union of the facts of its own callers' files only", () => {
    const map = mapBlast(FLAT);
    const [helper, other] = map.downstream;

    expect(helper!.endpoints).toEqual(['GET /x', 'POST /y']);
    expect(helper!.crons).toEqual(['nightly']);
    // `other` is called from a.ts, c.ts, d.ts: b.ts's POST /y must not leak in; d.ts has no facts.
    expect(other!.endpoints).toEqual(['GET /x']);
    expect(other!.crons).toEqual(['nightly']);
  });

  it('returns empty endpoint and cron lists when the facade has no factsByFile (ripgrep path)', () => {
    const { factsByFile: _omitted, ...withoutFacts } = FLAT;
    const map = mapBlast({ ...withoutFacts, impactedEndpoints: ['GET /x'] });
    expect(map.downstream).toHaveLength(2);
    for (const group of map.downstream) {
      expect(group.endpoints).toEqual([]);
      expect(group.crons).toEqual([]);
    }
  });

  it('writes the summary from the mapped counts', () => {
    const map = mapBlast(FLAT);
    expect(map.summary).toBe('3 changed symbols · 5 callers · 2 endpoints · 1 cron');
  });

  it('counts callers and facts after exclusion and de-duplication in the summary', () => {
    const map = mapBlast({
      changedSymbols: [sym('src/h.ts', 'helper')],
      callers: [
        call('src/h.ts', 'self', 'helper', 1),
        call('src/a.ts', 'runA', 'helper', 2),
        call('src/a.ts', 'dup', 'helper', 2),
      ],
      impactedEndpoints: ['GET /gone'],
      factsByFile: { 'src/a.ts': { endpoints: ['GET /x'], crons: [] } },
    });
    expect(map.summary).toBe('1 changed symbol · 1 caller · 1 endpoint · 0 crons');
  });

  it('passes degraded, reason and indexedSha through, and defaults degraded to false', () => {
    const degraded = mapBlast({ ...FLAT, degraded: true, reason: 'index_partial', indexedSha: 'sha1' });
    expect(degraded.degraded).toBe(true);
    expect(degraded.reason).toBe('index_partial');
    expect(degraded.indexedSha).toBe('sha1');

    const plain = mapBlast({ changedSymbols: [], callers: [], impactedEndpoints: [] });
    expect(plain.degraded).toBe(false);
    expect(plain.reason).toBeUndefined();
    expect(plain.downstream).toEqual([]);
    expect(plain.summary).toBe('0 changed symbols · 0 callers · 0 endpoints · 0 crons');
  });
});

/* Step B (AC-B2, item 22): every group carries `rank`, the highest rank of its callers, and
   `downstream` is sorted by it, highest first, ties by symbol name (ascending). */
describe('blast domain: rank and ordering (AC-B2)', () => {
  it('gives each group the highest rank among its callers', () => {
    const map = mapBlast(FLAT);
    // helper: callers ranked 9 and 8; other: 7, 6, 5.
    expect(map.downstream.map((g) => [g.symbol, g.rank])).toEqual([
      ['helper', 9],
      ['other', 7],
    ]);
  });

  it('sorts downstream by rank, highest first, whatever order the facade mentions the symbols in', () => {
    const map = mapBlast({
      changedSymbols: [sym('src/h.ts', 'low'), sym('src/h.ts', 'high'), sym('src/h.ts', 'mid')],
      callers: [
        call('src/a.ts', 'runA', 'low', 1, 2),
        call('src/b.ts', 'runB', 'high', 2, 8),
        call('src/c.ts', 'runC', 'mid', 3, 5),
        call('src/d.ts', 'runD', 'low', 4, 1),
      ],
      impactedEndpoints: [],
    });
    expect(map.downstream.map((g) => g.symbol)).toEqual(['high', 'mid', 'low']);
    expect(map.downstream.map((g) => g.rank)).toEqual([8, 5, 2]);
  });

  it('orders groups of equal rank by symbol name', () => {
    const map = mapBlast({
      changedSymbols: [sym('src/h.ts', 'zeta'), sym('src/h.ts', 'alpha'), sym('src/h.ts', 'mid')],
      callers: [
        call('src/a.ts', 'runA', 'zeta', 1, 5),
        call('src/b.ts', 'runB', 'alpha', 2, 5),
        call('src/c.ts', 'runC', 'mid', 3, 5),
      ],
      impactedEndpoints: [],
    });
    expect(map.downstream.map((g) => g.symbol)).toEqual(['alpha', 'mid', 'zeta']);
  });

  it('ignores callers dropped for living in the symbol own file when it takes the rank', () => {
    const map = mapBlast({
      changedSymbols: [sym('src/h.ts', 'helper')],
      callers: [
        call('src/h.ts', 'selfCall', 'helper', 1, 99),
        call('src/a.ts', 'runA', 'helper', 2, 4),
      ],
      impactedEndpoints: [],
    });
    expect(map.downstream).toHaveLength(1);
    expect(map.downstream[0]!.rank).toBe(4);
  });
});

describe('blast domain: formatBlastSummary', () => {
  it('uses the singular for exactly one of each', () => {
    expect(formatBlastSummary({ symbols: 1, callers: 1, endpoints: 1, crons: 1 })).toBe(
      '1 changed symbol · 1 caller · 1 endpoint · 1 cron',
    );
  });

  it('uses the plural for zero and for many', () => {
    expect(formatBlastSummary({ symbols: 0, callers: 2, endpoints: 0, crons: 12 })).toBe(
      '0 changed symbols · 2 callers · 0 endpoints · 12 crons',
    );
  });
});
