import { describe, it, expect } from 'vitest';
import type { GitHubClient, PrMeta } from '@devdigest/shared';
import { PullSyncService } from '../src/modules/pulls/service.js';
import type { PullDiffStats, PullMissingStats, PullRepoRef, PullStore } from '../src/modules/pulls/ports.js';
import { DIFF_STATS_BACKFILL_LIMIT } from '../src/modules/pulls/constants.js';
import { NotFoundError } from '../src/platform/errors.js';

const REPO: PullRepoRef = { id: 'repo-1', owner: 'acme', name: 'api' };

function pr(number: number): PrMeta {
  return {
    id: `gh-${number}`,
    number,
    title: `PR ${number}`,
    author: 'dev',
    branch: `feat-${number}`,
    base: 'main',
    head_sha: `sha${number}`,
    additions: 0,
    deletions: 0,
    files_count: 0,
    status: 'open',
    opened_at: null,
    updated_at: null,
  } as PrMeta;
}

class FakeStore implements PullStore {
  upserts: Array<{ workspaceId: string; repoId: string; numbers: number[] }> = [];
  statsUpdates: Array<{ id: string; stats: PullDiffStats }> = [];
  polled: Array<{ repoId: string; at: Date }> = [];
  missing: PullMissingStats[] = [];
  constructor(private repo: PullRepoRef | undefined = REPO) {}
  async findRepo(_ws: string, repoId: string) {
    return this.repo && this.repo.id === repoId ? this.repo : undefined;
  }
  async upsertFromGitHub(workspaceId: string, repoId: string, pulls: PrMeta[]) {
    this.upserts.push({ workspaceId, repoId, numbers: pulls.map((p) => p.number) });
  }
  async listMissingDiffStats(_repoId: string, limit: number) {
    return this.missing.slice(0, limit);
  }
  async updateDiffStats(id: string, stats: PullDiffStats) {
    this.statsUpdates.push({ id, stats });
  }
  async markPolled(repoId: string, at: Date) {
    this.polled.push({ repoId, at });
  }
}

function fakeGitHub(opts: { list?: PrMeta[]; listError?: Error; detailError?: Set<number> } = {}) {
  return {
    listPullRequests: async () => {
      if (opts.listError) throw opts.listError;
      return opts.list ?? [];
    },
    getPullRequest: async (_repo: unknown, n: number) => {
      if (opts.detailError?.has(n)) throw new Error('detail failed');
      return { additions: n, deletions: 1, files_count: 2 };
    },
  } as unknown as GitHubClient;
}

const silentLog = () => {
  const warnings: string[] = [];
  return { warnings, warn: (_obj: object, msg: string) => void warnings.push(msg) };
};

describe('PullSyncService', () => {
  it('findRepo throws NotFoundError for a repo outside the workspace', async () => {
    const svc = new PullSyncService({ pulls: new FakeStore(undefined), github: async () => fakeGitHub() });
    await expect(svc.findRepo('ws', 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('poll upserts the GitHub list, stamps last_polled_at and reports the count', async () => {
    const store = new FakeStore();
    const now = new Date('2026-12-01T00:00:00Z');
    const svc = new PullSyncService({ pulls: store, github: async () => fakeGitHub({ list: [pr(1), pr(2)] }) });
    await expect(svc.poll('ws', REPO.id, now)).resolves.toEqual({ synced: 2 });
    expect(store.upserts).toEqual([{ workspaceId: 'ws', repoId: REPO.id, numbers: [1, 2] }]);
    expect(store.polled).toEqual([{ repoId: REPO.id, at: now }]);
  });

  it('poll surfaces a missing GitHub token instead of hiding it', async () => {
    const svc = new PullSyncService({
      pulls: new FakeStore(),
      github: async () => {
        throw new Error('GITHUB_TOKEN is not configured');
      },
    });
    await expect(svc.poll('ws', REPO.id, new Date())).rejects.toThrow('GITHUB_TOKEN');
  });

  it('refreshForList is local-first: no GitHub client → no writes, no throw', async () => {
    const store = new FakeStore();
    store.missing = [{ id: 'p1', number: 1 }];
    const log = silentLog();
    const svc = new PullSyncService({
      pulls: store,
      github: async () => {
        throw new Error('offline');
      },
    });
    await svc.refreshForList('ws', REPO, log);
    expect(store.upserts).toHaveLength(0);
    expect(store.statsUpdates).toHaveLength(0);
    expect(log.warnings).toHaveLength(1);
  });

  it('refreshForList still backfills diff stats when the list sync fails', async () => {
    const store = new FakeStore();
    store.missing = [{ id: 'p7', number: 7 }];
    const svc = new PullSyncService({
      pulls: store,
      github: async () => fakeGitHub({ listError: new Error('rate limited') }),
    });
    await svc.refreshForList('ws', REPO, silentLog());
    expect(store.upserts).toHaveLength(0);
    expect(store.statsUpdates).toEqual([{ id: 'p7', stats: { additions: 7, deletions: 1, filesCount: 2 } }]);
  });

  it('refreshForList caps the backfill and skips PRs whose detail fetch fails', async () => {
    const store = new FakeStore();
    store.missing = Array.from({ length: DIFF_STATS_BACKFILL_LIMIT + 5 }, (_, i) => ({ id: `p${i + 1}`, number: i + 1 }));
    const log = silentLog();
    const svc = new PullSyncService({
      pulls: store,
      github: async () => fakeGitHub({ list: [pr(1)], detailError: new Set([3]) }),
    });
    await svc.refreshForList('ws', REPO, log);
    expect(store.upserts).toHaveLength(1);
    expect(store.statsUpdates).toHaveLength(DIFF_STATS_BACKFILL_LIMIT - 1);
    expect(store.statsUpdates.map((u) => u.id)).not.toContain('p3');
    expect(log.warnings).toEqual(['PR diff-stat backfill skipped']);
  });
});
