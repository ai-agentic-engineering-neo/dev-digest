/**
 * Incremental indexer (plan step 13): a file deleted between two SHAs is not a parse
 * failure, and a non-'full' index is rebuilt in full (Resync heals 'partial', even on
 * an unchanged SHA). In-memory repository stub, real tmpdir clone, no DB.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { runIncremental } from '../src/modules/repo-intel/pipeline/incremental.js';
import type { RepoIntelRepository } from '../src/modules/repo-intel/repository.js';
import { INDEXER_VERSION } from '../src/modules/repo-intel/constants.js';
import type { IndexState } from '../src/modules/repo-intel/types.js';
import type { Container } from '../src/platform/container.js';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';

// RepoIntelService builds its own RepoIntelRepository from container.db; swap the class for the
// in-memory stub (set per test) so the service runs the real pipeline without a DB.
const holder = vi.hoisted(() => ({ stub: null as unknown }));
vi.mock('../src/modules/repo-intel/repository.js', async (orig) => ({
  ...(await orig<typeof import('../src/modules/repo-intel/repository.js')>()),
  RepoIntelRepository: class {
    constructor() {
      return holder.stub as object;
    }
  },
}));

type Upsert = { status: IndexState['status']; lastIndexedSha: string; stats: Record<string, unknown> };

function makeRepo(root: string, initial: IndexState) {
  const upserts: Upsert[] = [];
  const symbols: { path: string; name: string }[] = [];
  let state: IndexState = initial;
  const stub = {
    getRepoBasics: async () => ({ id: 'r1', owner: 'acme', name: 'app', clonePath: root, defaultBranch: 'main' }),
    tryGetIndexState: async () => state,
    deleteAllForRepo: async () => {
      symbols.length = 0;
    },
    deleteForFiles: async () => {},
    insertSymbols: async (rows: { path: string; name: string }[]) => {
      symbols.push(...rows);
    },
    insertReferences: async () => {},
    upsertIndexState: async (s: Upsert & { filesIndexed: number; filesSkipped: number; indexerVersion: number }) => {
      upserts.push({ status: s.status, lastIndexedSha: s.lastIndexedSha, stats: s.stats });
      state = { ...state, status: s.status, lastIndexedSha: s.lastIndexedSha, filesIndexed: s.filesIndexed, filesSkipped: s.filesSkipped };
    },
    touchIndexState: async () => {},
    advanceSha: async () => {},
    replaceEdges: async () => {},
    replaceFileRank: async () => {},
    replaceFileFacts: async () => {},
    patchFileFacts: async () => {},
    resolveReferences: async () => {},
    getRepoMapCandidates: async () => [],
    deleteRepoMapCache: async () => {},
    putRepoMapCache: async () => {},
  };
  return { repo: stub as unknown as RepoIntelRepository, upserts, symbols };
}

const container = (head: string, diff: string[]) =>
  ({
    db: {},
    git: { currentHead: async () => head, diffNameOnly: async () => diff, sync: async () => {} },
    depgraph: { buildEdges: async () => [] },
    tokenizer: { count: (t: string) => Math.ceil(t.length / 4) },
  }) as unknown as Container;

const stateOf = (o: Partial<IndexState>): IndexState => ({
  repoId: 'r1',
  status: 'full',
  filesIndexed: 5,
  filesSkipped: 0,
  durationMs: 1,
  lastIndexedSha: 'sha-old',
  indexerVersion: INDEXER_VERSION,
  updatedAt: new Date(0),
  ...o,
});

describe('runIncremental — healing', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'repo-intel-heal-'));
    await mkdir(join(root, 'src'), { recursive: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const put = async (rel: string, body: string) => {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await writeFile(join(root, rel), body);
  };

  it('a file deleted in the diff keeps the index full with an empty parseDegraded and no skipped count', async () => {
    await put('src/kept.ts', 'export function kept() { return 1; }\n');
    const { repo, upserts } = makeRepo(root, stateOf({}));
    const out = await runIncremental(container('sha-new', ['src/removed.ts', 'src/kept.ts']), repo, { repoId: 'r1' });
    expect(out.status).toBe('full');
    expect(out.filesIndexed).toBe(1);
    expect(out.filesSkipped).toBe(0);
    expect(upserts.at(-1)!.stats.parseDegraded).toEqual([]);
    expect(upserts.at(-1)!.status).toBe('full');
  });

  it('a partial index is rebuilt in full on Resync even when the SHA did not move, and ends full', async () => {
    await put('src/a.ts', 'export function alpha() { return 1; }\n');
    const { repo, symbols, upserts } = makeRepo(root, stateOf({ status: 'partial', lastIndexedSha: 'sha-same' }));
    const out = await runIncremental(
      container('sha-same', []),
      repo,
      { repoId: 'r1' },
      { healIncomplete: true },
    );
    expect(out.reason).not.toBe('sha_unchanged');
    expect(out.status).toBe('full');
    expect(symbols.map((s) => s.name)).toContain('alpha'); // the walk re-parsed the whole clone
    expect(upserts.at(-1)).toMatchObject({ status: 'full', lastIndexedSha: 'sha-same' });
  });

  it.each([{ healIncomplete: true }, {}])(
    'a deleted file keeps a full index full with empty parseDegraded (opts %j)',
    async (opts) => {
      await put('src/kept.ts', 'export function kept() { return 1; }\n');
      const { repo, upserts } = makeRepo(root, stateOf({}));
      const out = await runIncremental(container('sha-new', ['src/removed.ts', 'src/kept.ts']), repo, { repoId: 'r1' }, opts);
      expect(out.status).toBe('full');
      expect(upserts.at(-1)!.status).toBe('full');
      expect(upserts.at(-1)!.stats.parseDegraded).toEqual([]);
    },
  );

  it('without the flag a partial index at the same SHA is left alone (sha_unchanged, still partial, no full pass)', async () => {
    await put('src/a.ts', 'export function alpha() { return 1; }\n');
    const { repo, symbols, upserts } = makeRepo(root, stateOf({ status: 'partial', lastIndexedSha: 'sha-same' }));
    const out = await runIncremental(container('sha-same', []), repo, { repoId: 'r1' });
    expect(out.reason).toBe('sha_unchanged');
    expect(out.status).toBe('partial');
    expect(symbols).toEqual([]);
    expect(upserts).toEqual([]);
  });
});

describe('RepoIntelService — Resync heals, Refresh does not', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'repo-intel-svc-'));
    await mkdir(join(root, 'src'), { recursive: true });
    await writeFile(join(root, 'src/a.ts'), 'export function alpha() { return 1; }\n');
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('resyncRepo rebuilds a partial index on the same SHA; refreshIndex leaves it partial', async () => {
    const partial = stateOf({ status: 'partial', lastIndexedSha: 'sha-same' });
    const c = container('sha-same', []);

    const refreshed = makeRepo(root, partial);
    holder.stub = refreshed.repo;
    const r1 = await new RepoIntelService(c).refreshIndex('r1');
    expect(r1.reason).toBe('sha_unchanged');
    expect(r1.status).toBe('partial');
    expect(refreshed.symbols).toEqual([]);

    const resynced = makeRepo(root, partial);
    holder.stub = resynced.repo;
    const r2 = await new RepoIntelService(c).resyncRepo('r1');
    expect(r2.status).toBe('full');
    expect(resynced.symbols.map((s) => s.name)).toContain('alpha');
  });
});
