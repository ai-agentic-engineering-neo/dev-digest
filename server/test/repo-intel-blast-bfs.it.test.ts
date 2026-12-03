/**
 * RepoIntelService.getBlastRadius on a real Postgres index: the breadth-first walk
 * over resolved references (symbols.exported, references.decl_file, file_rank,
 * file_facts, repo_index_state), including the SQL of getResolvedCallers.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { BFS_DEPTH, INDEXER_VERSION, MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

interface Sym { path: string; name: string; exported?: boolean }
interface Ref { from: string; to: string; declFile: string | null; line?: number }
interface Fixture {
  symbols: Sym[];
  refs: Ref[];
  facts?: Record<string, { endpoints: string[]; crons: string[] }>;
  status?: 'full' | 'partial' | 'failed';
  sha?: string;
}

d('getBlastRadius BFS on Postgres', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let svc: RepoIntelService;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    svc = new RepoIntelService({ config: { repoIntelEnabled: true }, db: pg.handle.db } as never);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function index(f: Fixture): Promise<string> {
    const db = pg.handle.db;
    const name = `bfs-${seq++}`;
    const [repo] = await db.insert(t.repos).values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` }).returning();
    const repoId = repo!.id;
    await db.insert(t.repoIndexState).values({
      repoId,
      lastIndexedSha: f.sha ?? 'sha-indexed',
      indexerVersion: INDEXER_VERSION,
      status: f.status ?? 'full',
    });
    if (f.symbols.length) {
      await db.insert(t.symbols).values(
        f.symbols.map((s, i) => ({ repoId, path: s.path, name: s.name, kind: 'function', line: 1, endLine: 9, exported: s.exported ?? true, contentHash: `h${i}` })),
      );
    }
    if (f.refs.length) {
      await db.insert(t.references).values(
        f.refs.map((r) => ({ repoId, fromPath: r.from, toSymbol: r.to, line: r.line ?? 2, declFile: r.declFile, contentHash: 'h' })),
      );
    }
    const files = [...new Set([...f.symbols.map((s) => s.path), ...f.refs.map((r) => r.from)])];
    await db.insert(t.fileRank).values(files.map((p) => ({ repoId, filePath: p, pagerank: 0.1, hotness: 0, rank: 0.1, percentile: 50 })));
    const facts = Object.entries(f.facts ?? {});
    if (facts.length) {
      await db.insert(t.fileFacts).values(facts.map(([filePath, v]) => ({ repoId, filePath, endpoints: v.endpoints, crons: v.crons })));
    }
    return repoId;
  }

  it('returns direct and indirect callers with via, attributes depth-2 endpoints, stops at BFS_DEPTH', async () => {
    const repoId = await index({
      symbols: [
        { path: 'src/lib.ts', name: 'alpha' },
        { path: 'src/svc.ts', name: 'svc' },
        { path: 'src/routes.ts', name: 'handler' },
        { path: 'src/server.ts', name: 'boot' },
      ],
      refs: [
        { from: 'src/svc.ts', to: 'alpha', declFile: 'src/lib.ts' },
        { from: 'src/routes.ts', to: 'svc', declFile: 'src/svc.ts' },
        { from: 'src/server.ts', to: 'handler', declFile: 'src/routes.ts' }, // depth 3
        { from: 'src/unresolved.ts', to: 'alpha', declFile: null }, // NULL decl_file never counts
      ],
      facts: { 'src/routes.ts': { endpoints: ['GET /things'], crons: [] } },
    });
    const out = await svc.getBlastRadius(repoId, ['src/lib.ts']);
    expect(BFS_DEPTH).toBe(2);
    expect(out.degraded).toBe(false);
    expect(out.indexedSha).toBe('sha-indexed');
    expect(out.callers.map((c) => [c.file, c.symbol, c.depth, c.via, c.viaSymbol])).toEqual([
      ['src/svc.ts', 'svc', 1, 'alpha', 'alpha'],
      ['src/routes.ts', 'handler', 2, 'svc', 'alpha'],
    ]);
    expect(out.impactedEndpoints).toEqual(['GET /things']);
    expect(out.factsByFile?.['src/routes.ts']?.endpoints).toEqual(['GET /things']);
  });

  it('survives an import cycle without duplicating callers', async () => {
    const repoId = await index({
      symbols: [
        { path: 'src/lib.ts', name: 'alpha' },
        { path: 'src/a.ts', name: 'fnA' },
        { path: 'src/b.ts', name: 'fnB' },
      ],
      refs: [
        { from: 'src/a.ts', to: 'alpha', declFile: 'src/lib.ts' },
        { from: 'src/b.ts', to: 'alpha', declFile: 'src/lib.ts' },
        { from: 'src/b.ts', to: 'fnA', declFile: 'src/a.ts' },
        { from: 'src/a.ts', to: 'fnB', declFile: 'src/b.ts', line: 3 },
      ],
    });
    const out = await svc.getBlastRadius(repoId, ['src/lib.ts']);
    expect(out.callers.map((c) => [c.symbol, c.depth]).sort()).toEqual([['fnA', 1], ['fnB', 1]]);
  });

  it('caps callers per changed symbol at MAX_CALLERS_PER_SYMBOL', async () => {
    const n = MAX_CALLERS_PER_SYMBOL + 5;
    const symbols: Sym[] = [{ path: 'src/lib.ts', name: 'alpha' }, { path: 'src/lib.ts', name: 'beta' }];
    const refs: Ref[] = [{ from: 'src/only-beta.ts', to: 'beta', declFile: 'src/lib.ts' }];
    for (let i = 0; i < n; i++) {
      symbols.push({ path: `src/c${i}.ts`, name: `c${i}`, exported: false });
      refs.push({ from: `src/c${i}.ts`, to: 'alpha', declFile: 'src/lib.ts' });
    }
    const out = await svc.getBlastRadius(await index({ symbols, refs }), ['src/lib.ts']);
    expect(out.callers.filter((c) => c.viaSymbol === 'alpha')).toHaveLength(MAX_CALLERS_PER_SYMBOL);
    expect(out.callers.filter((c) => c.viaSymbol === 'beta')).toHaveLength(1);
  });

  it('flags a partial index as index_partial but keeps the data; failed returns nothing', async () => {
    const base = {
      symbols: [{ path: 'src/lib.ts', name: 'alpha' }, { path: 'src/a.ts', name: 'fnA' }],
      refs: [{ from: 'src/a.ts', to: 'alpha', declFile: 'src/lib.ts' }],
    };
    const partial = await svc.getBlastRadius(await index({ ...base, status: 'partial' }), ['src/lib.ts']);
    expect(partial).toMatchObject({ degraded: true, reason: 'index_partial' });
    expect(partial.callers).toHaveLength(1);
    const failed = await svc.getBlastRadius(await index({ ...base, status: 'failed' }), ['src/lib.ts']);
    expect(failed).toMatchObject({ degraded: true, reason: 'index_failed', callers: [] });
  });
});
