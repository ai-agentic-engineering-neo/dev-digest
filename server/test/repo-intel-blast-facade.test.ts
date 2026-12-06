/**
 * repo-intel facade `getBlastRadius`: the persistent path with a patched `svc.repo` (same trick as
 * repo-intel-facade-degraded.test.ts). No Postgres, no clone.
 * Covers: callers capped per symbol, honest degraded/reason, indexedSha, and endpoint/cron
 * attribution through reverse import edges up to BFS_DEPTH.
 */
import { describe, it, expect } from 'vitest';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';
import type { RepoBasics } from '../src/modules/repo-intel/repository.js';
import type { IndexState } from '../src/modules/repo-intel/types.js';

interface SymRow {
  path: string;
  name: string;
  kind: string;
  line: number | null;
  endLine: number | null;
  exported: boolean;
  signature: string | null;
}
interface CallerRow {
  fromPath: string;
  toSymbol: string;
  line: number;
  rank: number;
}

const sym = (path: string, name: string): SymRow => ({
  path,
  name,
  kind: 'function',
  line: 1,
  endLine: 9,
  exported: true,
  signature: null,
});

const state = (over: Partial<IndexState> = {}): IndexState => ({
  repoId: 'r1',
  status: 'full',
  filesIndexed: 10,
  filesSkipped: 0,
  durationMs: 1,
  lastIndexedSha: 'sha-indexed',
  indexerVersion: 1,
  updatedAt: new Date(0),
  ...over,
});

interface World {
  flag?: boolean;
  state?: IndexState | null;
  basics?: RepoBasics | null;
  symbols?: SymRow[];
  callers?: CallerRow[];
  edges?: Array<{ fromFile: string; toFile: string }>;
  facts?: Record<string, { endpoints: string[]; crons: string[] }>;
}

function build(w: World): RepoIntelService {
  const container = {
    config: { repoIntelEnabled: w.flag ?? true },
    db: {} as never,
    codeIndex: { symbols: async () => [], references: async () => [] } as never,
  } as never;
  const svc = new RepoIntelService(container);
  (svc as unknown as { repo: Record<string, unknown> }).repo = {
    getRepoBasics: async () => w.basics ?? null,
    tryGetIndexState: async () => (w.state === undefined ? state() : w.state),
    getSymbolRows: async (_repoId: string, paths: string[]) =>
      (w.symbols ?? []).filter((s) => paths.includes(s.path)),
    getResolvedCallers: async (_repoId: string, _decl: string[], names: string[]) =>
      (w.callers ?? []).filter((c) => names.includes(c.toSymbol)),
    getEdges: async () => w.edges ?? [],
    getFileFacts: async (_repoId: string, files: string[]) =>
      Object.entries(w.facts ?? {})
        .filter(([file]) => files.includes(file))
        .map(([filePath, f]) => ({ filePath, endpoints: f.endpoints, crons: f.crons })),
  };
  return svc;
}

describe('RepoIntel facade getBlastRadius: callers limit', () => {
  it('caps callers per changed symbol, not over the whole list', async () => {
    // 25 callers of A (ranks 100..76) and 3 of B (ranks 3..1): B ranks below every A caller.
    const callersOfA: CallerRow[] = Array.from({ length: 25 }, (_, i) => ({
      fromPath: `src/callers/a${i}.ts`,
      toSymbol: 'A',
      line: i + 1,
      rank: 100 - i,
    }));
    const callersOfB: CallerRow[] = [3, 2, 1].map((rank) => ({
      fromPath: `src/callers/b${rank}.ts`,
      toSymbol: 'B',
      line: rank,
      rank,
    }));
    const svc = build({
      symbols: [sym('src/a.ts', 'A'), sym('src/b.ts', 'B')],
      callers: [...callersOfA, ...callersOfB],
    });

    const blast = await svc.getBlastRadius('r1', ['src/a.ts', 'src/b.ts']);

    const forA = blast.callers.filter((c) => c.viaSymbol === 'A');
    const forB = blast.callers.filter((c) => c.viaSymbol === 'B');
    expect(forA).toHaveLength(MAX_CALLERS_PER_SYMBOL);
    expect(forB).toHaveLength(3);
    expect(blast.callers).toHaveLength(MAX_CALLERS_PER_SYMBOL + 3);
    // The kept callers of A are the highest-ranked ones.
    expect(forA.map((c) => c.rank)).toEqual(
      Array.from({ length: MAX_CALLERS_PER_SYMBOL }, (_, i) => 100 - i),
    );
  });
});

describe('RepoIntel facade getBlastRadius: degraded, reason and indexedSha', () => {
  const oneCaller = {
    symbols: [sym('src/a.ts', 'A')],
    callers: [{ fromPath: 'src/c.ts', toSymbol: 'A', line: 4, rank: 1 }],
  };

  it('a full index is not degraded and reports the indexed sha', async () => {
    const blast = await build({ ...oneCaller, state: state({ status: 'full' }) }).getBlastRadius('r1', [
      'src/a.ts',
    ]);
    expect(blast.degraded).toBe(false);
    expect(blast.reason).toBeUndefined();
    expect(blast.indexedSha).toBe('sha-indexed');
    expect(blast.callers).toHaveLength(1);
  });

  it('a partial index is degraded with index_partial, and keeps its data', async () => {
    const blast = await build({ ...oneCaller, state: state({ status: 'partial' }) }).getBlastRadius('r1', [
      'src/a.ts',
    ]);
    expect(blast.degraded).toBe(true);
    expect(blast.reason).toBe('index_partial');
    expect(blast.indexedSha).toBe('sha-indexed');
    expect(blast.changedSymbols).toEqual([{ file: 'src/a.ts', name: 'A', kind: 'function' }]);
    expect(blast.callers).toHaveLength(1);
  });

  it('carries the indexed sha also when no changed file declares a symbol', async () => {
    const blast = await build({ symbols: [], state: state({ status: 'full' }) }).getBlastRadius('r1', [
      'README.md',
    ]);
    expect(blast.changedSymbols).toEqual([]);
    expect(blast.callers).toEqual([]);
    expect(blast.degraded).toBe(false);
    expect(blast.indexedSha).toBe('sha-indexed');
  });

  it('flag off -> degraded with flag_off', async () => {
    const blast = await build({ flag: false, state: state() }).getBlastRadius('r1', ['src/a.ts']);
    expect(blast.degraded).toBe(true);
    expect(blast.reason).toBe('flag_off');
  });

  it('a failed index -> degraded with index_failed', async () => {
    const blast = await build({ state: state({ status: 'failed' }) }).getBlastRadius('r1', ['src/a.ts']);
    expect(blast.degraded).toBe(true);
    expect(blast.reason).toBe('index_failed');
  });

  it('a degraded index keeps the reason the indexer stamped', async () => {
    const blast = await build({
      state: state({ status: 'degraded', degraded: true, degradedReason: 'repo_too_large' }),
    }).getBlastRadius('r1', ['src/a.ts']);
    expect(blast.degraded).toBe(true);
    expect(blast.reason).toBe('repo_too_large');
  });

  it('flag on but no index row -> no_data', async () => {
    const blast = await build({ state: null }).getBlastRadius('r1', ['src/a.ts']);
    expect(blast.degraded).toBe(true);
    expect(blast.reason).toBe('no_data');
  });
});

describe('RepoIntel facade getBlastRadius: endpoint attribution through imports', () => {
  // The chain below assumes BFS_DEPTH = 2 (constants.ts): caller.ts <- service.ts <- routes.ts
  // is reached, top.ts is the third step and is not.
  // top.ts -> routes.ts -> service.ts -> caller.ts   (importer -> imported)
  const edges = [
    { fromFile: 'src/top.ts', toFile: 'src/routes.ts' },
    { fromFile: 'src/routes.ts', toFile: 'src/service.ts' },
    { fromFile: 'src/service.ts', toFile: 'src/caller.ts' },
  ];

  it('gives the caller file the facts of files importing it within two steps, own facts first, and stops at three', async () => {
    const svc = build({
      symbols: [sym('src/helper.ts', 'helper')],
      callers: [{ fromPath: 'src/caller.ts', toSymbol: 'helper', line: 7, rank: 1 }],
      edges,
      facts: {
        'src/caller.ts': { endpoints: ['GET /own'], crons: [] },
        'src/service.ts': { endpoints: ['GET /x'], crons: [] },
        'src/routes.ts': { endpoints: ['GET /x', 'POST /y'], crons: ['nightly'] },
        'src/top.ts': { endpoints: ['GET /too-deep'], crons: ['too-deep-cron'] },
      },
    });

    const blast = await svc.getBlastRadius('r1', ['src/helper.ts']);

    const facts = blast.factsByFile!['src/caller.ts']!;
    expect(facts.endpoints).toEqual(['GET /own', 'GET /x', 'POST /y']);
    expect(facts.crons).toEqual(['nightly']);
    expect(blast.impactedEndpoints).toEqual(
      expect.arrayContaining(['GET /own', 'GET /x', 'POST /y']),
    );
    expect(blast.impactedEndpoints).not.toContain('GET /too-deep');
  });

  it('terminates on an import cycle', async () => {
    const svc = build({
      symbols: [sym('src/helper.ts', 'helper')],
      callers: [{ fromPath: 'src/caller.ts', toSymbol: 'helper', line: 7, rank: 1 }],
      edges: [
        { fromFile: 'src/service.ts', toFile: 'src/caller.ts' },
        { fromFile: 'src/caller.ts', toFile: 'src/service.ts' },
      ],
      facts: { 'src/service.ts': { endpoints: ['GET /x'], crons: [] } },
    });
    const blast = await svc.getBlastRadius('r1', ['src/helper.ts']);
    expect(blast.factsByFile?.['src/caller.ts']?.endpoints).toEqual(['GET /x']);
  });
});
