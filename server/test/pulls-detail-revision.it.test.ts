import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { GitHubClient, PrDetail } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { createPr } from './helpers/pr-fixtures.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { PullRepository } from '../src/modules/pulls/repository.js';
import { PullsService } from '../src/modules/pulls/service.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const commit = (sha: string) => ({ sha, message: 'm', author: 'ada', committed_at: null });

function detail(headSha: string, paths: string[], commits = [commit(headSha)]): PrDetail {
  return {
    number: 1,
    title: 'PR',
    author: 'ada',
    branch: 'feat',
    base: 'main',
    head_sha: headSha,
    additions: paths.length,
    deletions: 0,
    files_count: paths.length,
    status: 'open',
    body: `body@${headSha}`,
    files: paths.map((path) => ({ path, additions: 1, deletions: 0, patch: '@@' })),
    commits,
  };
}

d('PullsService.get / replaceDetailAtRevision (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const db = () => pg.handle.db;
  const servicesFor = (live: PrDetail | (() => Promise<PrDetail>)) => {
    const store = new PullRepository(db());
    const gh = {
      getPullRequest: vi.fn(async () => (typeof live === 'function' ? live() : live)),
    } as unknown as GitHubClient;
    return {
      store,
      service: new PullsService({ store, github: async () => gh, log: { warn: vi.fn() } }),
    };
  };
  const state = async (prId: string) => {
    const [pr] = await db().select().from(t.pullRequests).where(eq(t.pullRequests.id, prId));
    const files = await db().select().from(t.prFiles).where(eq(t.prFiles.prId, prId));
    const commits = await db().select().from(t.prCommits).where(eq(t.prCommits.prId, prId));
    return { pr: pr!, files, commits };
  };

  it('writes files, commits, body and files_head_sha as one pair; head_sha stays poll-owned', async () => {
    const { pr } = await createPr(db(), workspaceId, { headSha: 'abc', files: [{ path: 'old.ts' }] });
    const { service } = servicesFor(detail('abc', ['a.ts', 'b.ts']));
    await service.get(workspaceId, pr.id);
    const s = await state(pr.id);
    expect(s.files.map((f) => f.path).sort()).toEqual(['a.ts', 'b.ts']);
    expect(s.pr.filesHeadSha).toBe('abc');
    expect(s.pr.body).toBe('body@abc');
    expect(s.pr.headSha).toBe('abc');
    expect(s.commits).toHaveLength(1);
  });

  it('unproven revision (last commit != head) stores files_head_sha NULL', async () => {
    const { pr } = await createPr(db(), workspaceId, { headSha: 'abc', filesHeadSha: 'stale' });
    const { service } = servicesFor(detail('abc', ['a.ts'], [commit('abc'), commit('later')]));
    await service.get(workspaceId, pr.id);
    const s = await state(pr.id);
    expect(s.files).toHaveLength(1);
    expect(s.pr.filesHeadSha).toBeNull();
  });

  it('rollback keeps the old pair when the write fails midway', async () => {
    const { pr } = await createPr(db(), workspaceId, {
      headSha: 'abc',
      filesHeadSha: 'old-rev',
      files: [{ path: 'old.ts' }],
    });
    const store = new PullRepository(db());
    const bad = [{ path: null as unknown as string, additions: 1, deletions: 0, patch: null }];
    await expect(
      store.replaceDetailAtRevision(
        pr.id,
        { body: 'NEW', additions: 9, deletions: 9, filesCount: 9, filesHeadSha: 'new-rev' },
        bad,
        [],
      ),
    ).rejects.toThrow();
    const s = await state(pr.id);
    expect(s.files.map((f) => f.path)).toEqual(['old.ts']);
    expect(s.pr.filesHeadSha).toBe('old-rev');
    expect(s.pr.body).not.toBe('NEW');
    expect(s.pr.additions).not.toBe(9);
  });

  it('concurrent get() calls leave no duplicate rows', async () => {
    const { pr } = await createPr(db(), workspaceId, { headSha: 'abc', files: [{ path: 'old.ts' }] });
    const paths = ['a.ts', 'b.ts', 'c.ts'];
    const { service } = servicesFor(detail('abc', paths, [commit('x'), commit('abc')]));
    await Promise.all(Array.from({ length: 8 }, () => service.get(workspaceId, pr.id)));
    const s = await state(pr.id);
    expect(s.files.map((f) => f.path).sort()).toEqual(paths);
    expect(s.commits).toHaveLength(2);
    expect(s.pr.filesHeadSha).toBe('abc');
  });
});
