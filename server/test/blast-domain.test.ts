import { describe, it, expect } from 'vitest';
import { mapBlastResult, emptyBlast, type BlastResultLike } from '../src/modules/blast/domain.js';

const caller = (file: string, symbol: string, viaSymbol: string, line: number, rank = 1) => ({
  file,
  symbol,
  viaSymbol,
  line,
  rank,
});

const base: BlastResultLike = {
  changedSymbols: [
    { name: 'rateLimit', file: 'src/rl.ts', kind: 'function' },
    { name: 'audit', file: 'src/audit.ts', kind: 'function' },
    { name: 'unused', file: 'src/unused.ts', kind: 'function' },
  ],
  callers: [
    caller('src/routes/a.ts', 'handlerA', 'rateLimit', 10, 0.2),
    caller('src/routes/a.ts', 'handlerA', 'rateLimit', 10, 0.2),
    caller('src/rl.ts', 'selfCall', 'rateLimit', 3, 0.9),
    caller('src/jobs/b.ts', 'runB', 'rateLimit', 7, 0.1),
    caller('src/routes/c.ts', 'handlerC', 'audit', 5, 0.8),
  ],
  factsByFile: {
    'src/routes/a.ts': { endpoints: ['POST /b', 'GET /a'], crons: [] },
    'src/jobs/b.ts': { endpoints: ['GET /a'], crons: ['0 * * * *'] },
    'src/routes/c.ts': { endpoints: ['GET /c'], crons: [] },
  },
};

describe('mapBlastResult', () => {
  const out = mapBlastResult(base, 20);

  it('groups callers per symbol, once per file:line, dropping the symbol own file', () => {
    const rl = out.downstream.find((d) => d.symbol === 'rateLimit')!;
    expect(rl.callers).toEqual([
      { name: 'handlerA', file: 'src/routes/a.ts', line: 10 },
      { name: 'runB', file: 'src/jobs/b.ts', line: 7 },
    ]);
  });

  it('dedupes and sorts endpoints, keeps crons apart', () => {
    const rl = out.downstream.find((d) => d.symbol === 'rateLimit')!;
    expect(rl.endpoints_affected).toEqual(['GET /a', 'POST /b']);
    expect(rl.crons_affected).toEqual(['0 * * * *']);
  });

  it('orders by best caller rank, then appends symbols without callers', () => {
    expect(out.downstream.map((d) => d.symbol)).toEqual(['audit', 'rateLimit', 'unused']);
    expect(out.downstream[2]).toEqual({
      symbol: 'unused',
      callers: [],
      endpoints_affected: [],
      crons_affected: [],
    });
  });

  it('breaks rank ties by name', () => {
    const r = mapBlastResult(
      {
        changedSymbols: [
          { name: 'b', file: 'x.ts', kind: 'function' },
          { name: 'a', file: 'y.ts', kind: 'function' },
        ],
        callers: [caller('c.ts', 's', 'b', 1, 0.5), caller('d.ts', 't', 'a', 2, 0.5)],
      },
      20,
    );
    expect(r.downstream.map((d) => d.symbol)).toEqual(['a', 'b']);
  });

  it('summarises counts that match the body', () => {
    expect(out.summary).toBe('3 symbols · 3 callers · 3 endpoints · 1 crons');
    expect(out.degraded).toBeUndefined();
  });

  it('maps empty input to the zero summary', () => {
    expect(mapBlastResult({ changedSymbols: [], callers: [] }, 20).summary).toBe(
      '0 symbols · 0 callers · 0 endpoints · 0 crons',
    );
  });

  it('passes degraded and reason through, with empty facts when factsByFile is absent', () => {
    const r = mapBlastResult(
      {
        changedSymbols: [{ name: 'f', file: 'a.ts', kind: 'function' }],
        callers: [caller('b.ts', 'g', 'f', 1)],
        degraded: true,
        reason: 'no_data',
      },
      20,
    );
    expect(r.degraded).toBe(true);
    expect(r.reason).toBe('no_data');
    expect(r.downstream[0]!.endpoints_affected).toEqual([]);
    expect(r.downstream[0]!.crons_affected).toEqual([]);
  });

  it('sets caller_limit only when the callers reached the limit', () => {
    expect(mapBlastResult(base, 5).caller_limit).toBe(5);
    expect(mapBlastResult(base, 6).caller_limit).toBeUndefined();
  });
});

describe('emptyBlast', () => {
  it('is degraded with the given reason', () => {
    expect(emptyBlast('no_data')).toEqual({
      changed_symbols: [],
      downstream: [],
      summary: '0 symbols · 0 callers · 0 endpoints · 0 crons',
      degraded: true,
      reason: 'no_data',
    });
  });
});
