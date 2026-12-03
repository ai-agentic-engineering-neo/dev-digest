import { describe, it, expect } from 'vitest';
import { RepoIntelService, capCallersPerSymbol } from '../src/modules/repo-intel/service.js';
import { BFS_DEPTH, MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';
import type { BlastCallerRow, IndexState } from '../src/modules/repo-intel/types.js';

/**
 * RepoIntelService.getBlastRadius on a fake in-memory repository (same patching
 * trick as repo-intel-facade-degraded.test.ts). The fake mimics the SQL contract of
 * `getResolvedCallers` (decl_file IN … AND to_symbol IN …, joined with file_rank) and
 * counts every call so the per-request query budget is observable.
 */

interface Sym { path: string; name: string; line: number; exported?: boolean }
interface Ref { from: string; to: string; declFile: string; line: number }

interface World {
  symbols: Sym[];
  refs: Ref[];
  facts?: Record<string, { endpoints: string[]; crons: string[] }>;
  rank?: Record<string, number>;
  state?: Partial<IndexState> | null;
  flag?: boolean;
  throwOn?: 'getSymbolRows';
}

function build(w: World) {
  const calls = { state: 0, symbolRows: 0, callers: 0, facts: 0 };
  let codeIndexUsed = false;
  const container = {
    config: { repoIntelEnabled: w.flag ?? true },
    db: {} as never,
    codeIndex: new Proxy({}, { get: () => { codeIndexUsed = true; throw new Error('codeIndex must not be used'); } }),
  } as never;
  const svc = new RepoIntelService(container);
  const state: IndexState | null =
    w.state === null
      ? null
      : ({
          repoId: 'r1',
          status: 'full',
          filesIndexed: 1,
          filesSkipped: 0,
          durationMs: 1,
          lastIndexedSha: 'sha-1',
          indexerVersion: 2,
          updatedAt: new Date(0),
          ...w.state,
        } as IndexState);
  (svc as unknown as { repo: Record<string, unknown> }).repo = {
    tryGetIndexState: async () => {
      calls.state++;
      return state;
    },
    getSymbolRows: async (_id: string, paths: string[]) => {
      calls.symbolRows++;
      if (w.throwOn === 'getSymbolRows') throw new Error('db down');
      return w.symbols
        .filter((s) => paths.includes(s.path))
        .map((s) => ({ path: s.path, name: s.name, kind: 'function', line: s.line, endLine: s.line + 5, exported: s.exported ?? true, signature: null }));
    },
    getResolvedCallers: async (_id: string, declFiles: string[], names: string[]) => {
      calls.callers++;
      return w.refs
        .filter((r) => declFiles.includes(r.declFile) && names.includes(r.to))
        .map((r) => ({ fromPath: r.from, toSymbol: r.to, declFile: r.declFile, line: r.line, rank: w.rank?.[r.from] ?? 0.5 }));
    },
    getFileFacts: async (_id: string, files: string[]) => {
      calls.facts++;
      return files.filter((f) => w.facts?.[f]).map((f) => ({ filePath: f, ...w.facts![f]! }));
    },
  };
  return { svc, calls, codeIndexUsed: () => codeIndexUsed };
}

/** lib.ts declares `alpha`; every caller file gets one exported fn at line 1. */
const LIB: Sym = { path: 'src/lib.ts', name: 'alpha', line: 1 };
const fn = (path: string, name: string, exported = true): Sym => ({ path, name, line: 1, exported });
const ref = (from: string, to: string, declFile: string, line = 2): Ref => ({ from, to, declFile, line });

describe('getBlastRadius — degraded reasons', () => {
  it('flag_off: degraded, repository untouched', async () => {
    const { svc, calls } = build({ flag: false, symbols: [], refs: [] });
    const out = await svc.getBlastRadius('r1', ['src/lib.ts']);
    expect(out).toMatchObject({ degraded: true, reason: 'flag_off', callers: [] });
    expect(calls.state).toBe(0);
  });

  it('no_data when there is no index row', async () => {
    const { svc } = build({ state: null, symbols: [], refs: [] });
    expect(await svc.getBlastRadius('r1', ['src/lib.ts'])).toMatchObject({ degraded: true, reason: 'no_data' });
  });

  it('index_failed for a failed row; the stamped degradedReason for a degraded row', async () => {
    const failed = build({ state: { status: 'failed', degradedReason: undefined }, symbols: [], refs: [] });
    expect((await failed.svc.getBlastRadius('r1', ['a.ts'])).reason).toBe('index_failed');
    const degraded = build({ state: { status: 'degraded', degradedReason: 'repo_too_large' }, symbols: [], refs: [] });
    expect((await degraded.svc.getBlastRadius('r1', ['a.ts'])).reason).toBe('repo_too_large');
  });

  it('index_partial still returns the data, flagged degraded', async () => {
    const { svc } = build({
      state: { status: 'partial' },
      symbols: [LIB, fn('src/a.ts', 'fnA')],
      refs: [ref('src/a.ts', 'alpha', 'src/lib.ts')],
    });
    const out = await svc.getBlastRadius('r1', ['src/lib.ts']);
    expect(out).toMatchObject({ degraded: true, reason: 'index_partial' });
    expect(out.callers.map((c) => c.symbol)).toEqual(['fnA']);
  });

  it('a repository error degrades to no_data without throwing; the clone/codeIndex is never read', async () => {
    const { svc, codeIndexUsed } = build({ symbols: [], refs: [], throwOn: 'getSymbolRows' });
    await expect(svc.getBlastRadius('r1', ['src/lib.ts'])).resolves.toMatchObject({ degraded: true, reason: 'no_data' });
    expect(codeIndexUsed()).toBe(false);
  });
});

describe('getBlastRadius — breadth-first walk', () => {
  it('chain B <- C <- D stops at BFS_DEPTH; depth-2 node carries via and the root; facts include depth-2 files; indexedSha returned; query budget respected', async () => {
    const { svc, calls, codeIndexUsed } = build({
      symbols: [LIB, fn('src/b.ts', 'fnB'), fn('src/c.ts', 'fnC'), fn('src/d.ts', 'fnD')],
      refs: [
        ref('src/b.ts', 'alpha', 'src/lib.ts'),
        ref('src/c.ts', 'fnB', 'src/b.ts'),
        ref('src/d.ts', 'fnC', 'src/c.ts'),
      ],
      facts: { 'src/c.ts': { endpoints: ['GET /c'], crons: ['* * * * *'] } },
    });
    const out = await svc.getBlastRadius('r1', ['src/lib.ts']);
    expect(BFS_DEPTH).toBe(2);
    expect(out.callers.map((c) => [c.symbol, c.depth, c.via, c.viaSymbol])).toEqual([
      ['fnB', 1, 'alpha', 'alpha'],
      ['fnC', 2, 'fnB', 'alpha'],
    ]);
    expect(out.impactedEndpoints).toEqual(['GET /c']);
    expect(out.factsByFile).toEqual({ 'src/c.ts': { endpoints: ['GET /c'], crons: ['* * * * *'] } });
    expect(out.indexedSha).toBe('sha-1');
    expect(out.degraded).toBe(false);
    expect(calls.state + calls.symbolRows + calls.callers + calls.facts).toBeLessThanOrEqual(3 + 2 * BFS_DEPTH);
    expect(codeIndexUsed()).toBe(false);
  });

  it('a mutual import cycle neither loops nor duplicates: a caller reachable at depth 1 and 2 appears once at depth 1', async () => {
    const { svc } = build({
      symbols: [LIB, fn('src/a.ts', 'fnA'), fn('src/b.ts', 'fnB')],
      refs: [
        ref('src/a.ts', 'alpha', 'src/lib.ts'),
        ref('src/b.ts', 'alpha', 'src/lib.ts'),
        ref('src/b.ts', 'fnA', 'src/a.ts'),
        ref('src/a.ts', 'fnB', 'src/b.ts', 3),
      ],
    });
    const out = await svc.getBlastRadius('r1', ['src/lib.ts']);
    expect(out.callers.map((c) => [c.symbol, c.depth]).sort()).toEqual([['fnA', 1], ['fnB', 1]]);
  });

  it('never lists the declaring file as a caller at any depth', async () => {
    const { svc } = build({
      symbols: [LIB, { path: 'src/lib.ts', name: 'selfUse', line: 10 }, fn('src/a.ts', 'fnA')],
      refs: [
        ref('src/a.ts', 'alpha', 'src/lib.ts'),
        ref('src/lib.ts', 'fnA', 'src/a.ts', 12), // depth-2 hit coming from the declaring file
      ],
    });
    const out = await svc.getBlastRadius('r1', ['src/lib.ts']);
    expect(out.callers.map((c) => c.file)).toEqual(['src/a.ts']);
  });

  it('does not expand non-exported callers or callers named by the file-basename fallback; empty frontier skips later hops', async () => {
    const { svc, calls } = build({
      symbols: [LIB, fn('src/priv.ts', 'helper', false)],
      refs: [
        ref('src/priv.ts', 'alpha', 'src/lib.ts'),
        ref('src/top.ts', 'alpha', 'src/lib.ts', 1), // no symbol rows in top.ts -> basename fallback
        ref('src/up1.ts', 'helper', 'src/priv.ts'),
        ref('src/up2.ts', 'top.ts', 'src/top.ts'),
      ],
    });
    const out = await svc.getBlastRadius('r1', ['src/lib.ts']);
    expect(out.callers.map((c) => c.symbol).sort()).toEqual(['helper', 'top.ts']);
    expect(out.callers.every((c) => c.depth === 1)).toBe(true);
    expect(calls.callers).toBe(1); // frontier empty -> hop 2 never queried
  });

  it('filters hop-2 hits by (declFile, toSymbol) pairs, not their cartesian product', async () => {
    const { svc } = build({
      symbols: [LIB, fn('src/a.ts', 'fnA'), fn('src/b.ts', 'fnB')],
      refs: [
        ref('src/a.ts', 'alpha', 'src/lib.ts'),
        ref('src/b.ts', 'alpha', 'src/lib.ts'),
        ref('src/x.ts', 'fnB', 'src/a.ts'), // pair (a.ts, fnB) is NOT on the frontier
        ref('src/y.ts', 'fnA', 'src/a.ts'), // pair (a.ts, fnA) is
      ],
    });
    const out = await svc.getBlastRadius('r1', ['src/lib.ts']);
    const depth2 = out.callers.filter((c) => c.depth === 2).map((c) => c.file);
    expect(depth2).toEqual(['src/y.ts']);
  });
});

describe('getBlastRadius — per-symbol cap across depths', () => {
  it('caps each changed symbol independently (25 + 3 direct -> 20 + 3)', async () => {
    const symbols: Sym[] = [LIB, { path: 'src/lib.ts', name: 'beta', line: 20 }];
    const refs: Ref[] = [];
    for (let i = 0; i < 25; i++) {
      symbols.push(fn(`src/a${i}.ts`, `fa${i}`, false));
      refs.push(ref(`src/a${i}.ts`, 'alpha', 'src/lib.ts'));
    }
    for (let i = 0; i < 3; i++) {
      symbols.push(fn(`src/b${i}.ts`, `fb${i}`, false));
      refs.push(ref(`src/b${i}.ts`, 'beta', 'src/lib.ts'));
    }
    const out = await build({ symbols, refs }).svc.getBlastRadius('r1', ['src/lib.ts']);
    const per = (s: string) => out.callers.filter((c) => c.viaSymbol === s).length;
    expect(per('alpha')).toBe(MAX_CALLERS_PER_SYMBOL);
    expect(per('beta')).toBe(3);
  });

  it('shares the cap between depths with direct callers first (15 direct + 10 indirect -> 15 + 5)', async () => {
    const symbols: Sym[] = [LIB];
    const refs: Ref[] = [];
    for (let i = 0; i < 15; i++) {
      symbols.push(fn(`src/d${i}.ts`, `fd${i}`));
      refs.push(ref(`src/d${i}.ts`, 'alpha', 'src/lib.ts'));
    }
    for (let j = 0; j < 10; j++) {
      symbols.push(fn(`src/i${j}.ts`, `fi${j}`, false));
      refs.push(ref(`src/i${j}.ts`, 'fd0', 'src/d0.ts'));
    }
    const out = await build({ symbols, refs }).svc.getBlastRadius('r1', ['src/lib.ts']);
    expect(out.callers.filter((c) => c.depth === 1)).toHaveLength(15);
    expect(out.callers.filter((c) => c.depth === 2)).toHaveLength(5);
  });
});

describe('capCallersPerSymbol', () => {
  const n = (o: Partial<BlastCallerRow>): BlastCallerRow => ({
    file: 'f.ts', symbol: 's', viaSymbol: 'v', depth: 1, via: 'v', line: 1, rank: 0.1, ...o,
  });
  it('prefers lower depth, then higher rank, and counts per viaSymbol', () => {
    const out = capCallersPerSymbol(
      [n({ file: 'deep.ts', depth: 2, rank: 0.9 }), n({ file: 'hi.ts', rank: 0.8 }), n({ file: 'lo.ts', rank: 0.1 }), n({ file: 'o.ts', viaSymbol: 'other' })],
      2,
    );
    expect(out.map((x) => x.file).sort()).toEqual(['hi.ts', 'lo.ts', 'o.ts']);
  });
});
