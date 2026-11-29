/**
 * PullsService — hermetic application-layer test (onion rule OA-T1): an
 * in-memory PullsStore, MockGitHubClient and MockUnitOfWork. No DB, no network.
 */
import { describe, it, expect } from 'vitest';
import type { PrDetail, PrMeta } from '@devdigest/shared';
import { MockGitHubClient, MockUnitOfWork } from '../src/adapters/mocks.js';
import { ConfigError, NotFoundError } from '../src/platform/errors.js';
import { PullsService } from '../src/modules/pulls/service.js';
import type { PullsStore } from '../src/modules/pulls/ports.js';
import type { DiffStats, PullRecord, RepoCoords } from '../src/modules/pulls/types.js';

const REPO: RepoCoords = { id: 'repo-1', owner: 'acme', name: 'api' };
const WS = 'ws-1';

function record(over: Partial<PullRecord> = {}): PullRecord {
  return {
    id: 'pr-1',
    repoId: REPO.id,
    number: 7,
    title: 'Persisted PR',
    author: 'dev',
    branch: 'feat',
    base: 'main',
    headSha: 'abc',
    lastReviewedSha: null,
    additions: 0,
    deletions: 0,
    filesCount: 0,
    status: 'open',
    body: 'persisted body',
    openedAt: null,
    updatedAt: null,
    ...over,
  };
}

class FakeStore implements PullsStore {
  pulls: PullRecord[] = [];
  upserted: PrMeta[] = [];
  polledAt: Date | null = null;
  stats: Record<string, DiffStats> = {};
  replaced: string[] = [];

  async findRepo(ws: string, id: string) {
    return ws === WS && id === REPO.id ? REPO : undefined;
  }
  async findRepoById(id: string) {
    return id === REPO.id ? REPO : undefined;
  }
  async findPull(ws: string, id: string) {
    return ws === WS ? this.pulls.find((p) => p.id === id) : undefined;
  }
  async listByRepo() {
    return this.pulls.map((p) => ({ ...p }));
  }
  async upsertFromGitHub(_ws: string, _repo: string, pulls: PrMeta[]) {
    this.upserted.push(...pulls);
    return pulls.length;
  }
  async updateDiffStats(prId: string, stats: DiffStats) {
    this.stats[prId] = stats;
  }
  async touchRepoPolled(_repo: string, at: Date) {
    this.polledAt = at;
  }
  async latestReviewScores() {
    return new Map([['pr-1', 88]]);
  }
  async runCosts() {
    return [
      { prId: 'pr-1', costUsd: 0.25 },
      { prId: 'pr-1', costUsd: 0.5 },
    ];
  }
  async replaceDetail(prId: string, _detail: PrDetail) {
    this.replaced.push(prId);
  }
  async listFiles() {
    return [{ path: 'a.ts', additions: 1, deletions: 0, patch: null }];
  }
  async listCommits() {
    return [];
  }
}

const offline = async () => {
  throw new ConfigError('no token');
};

function make(github: () => Promise<MockGitHubClient> = async () => new MockGitHubClient()) {
  const store = new FakeStore();
  const uow = new MockUnitOfWork();
  const warnings: string[] = [];
  const service = new PullsService({
    repo: store,
    github,
    uow,
    log: { warn: (_o, msg) => warnings.push(msg ?? '') },
    now: () => Date.parse('2026-11-29T00:00:00Z'),
  });
  return { service, store, uow, warnings };
}

describe('PullsService', () => {
  it('listForRepo: syncs, backfills zeroed diff stats, rolls up score + cost', async () => {
    const { service, store } = make();
    store.pulls = [record()];
    const list = await service.listForRepo(WS, REPO.id);

    expect(store.upserted).toHaveLength(1);
    expect(store.stats['pr-1']).toEqual({ additions: 247, deletions: 38, filesCount: 9 });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'pr-1', additions: 247, score: 88, cost_usd: 0.75, status: 'needs_review' });
  });

  it('listForRepo: offline GitHub degrades to persisted PRs with a warning', async () => {
    const { service, store, warnings } = make(offline);
    store.pulls = [record()];
    const list = await service.listForRepo(WS, REPO.id);

    expect(store.upserted).toHaveLength(0);
    expect(list[0]?.additions).toBe(0);
    expect(warnings.some((w) => w.includes('serving persisted PRs'))).toBe(true);
  });

  it('listForRepo: unknown repo → NotFoundError', async () => {
    const { service } = make();
    await expect(service.listForRepo(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('syncFromGitHub: upsert + last_polled_at happen in ONE unit of work', async () => {
    const { service, store, uow } = make();
    const res = await service.syncFromGitHub(WS, REPO.id);

    expect(res).toEqual({ synced: 1 });
    expect(uow.runs).toBe(1);
    expect(store.polledAt?.toISOString()).toBe('2026-11-29T00:00:00.000Z');
  });

  it('syncFromGitHub: no token is an error (manual poll needs GitHub)', async () => {
    const { service } = make(offline);
    await expect(service.syncFromGitHub(WS, REPO.id)).rejects.toBeInstanceOf(ConfigError);
  });

  it('detail: offline falls back to the persisted copy', async () => {
    const { service, store } = make(offline);
    store.pulls = [record()];
    const d = await service.detail(WS, 'pr-1');

    expect(store.replaced).toHaveLength(0);
    expect(d).toMatchObject({ id: 'pr-1', body: 'persisted body', files: [{ path: 'a.ts' }] });
  });

  it('detail: online replaces stored detail inside a unit of work', async () => {
    const { service, store, uow } = make();
    store.pulls = [record()];
    const d = await service.detail(WS, 'pr-1');

    expect(store.replaced).toEqual(['pr-1']);
    expect(uow.runs).toBe(1);
    expect(d.id).toBe('pr-1');
  });
});
