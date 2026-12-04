/**
 * PullRepository against real Postgres: the batched GitHub upsert must stay
 * idempotent, refresh only the fields GitHub can change, keep backfilled diff
 * stats, and tolerate duplicate PR numbers inside one batch.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { PrMeta } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { PullRepository } from '../src/modules/pulls/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

function pr(number: number, overrides: Partial<PrMeta> = {}): PrMeta {
  return {
    id: `gh-${number}`,
    number,
    title: `PR ${number}`,
    author: 'dev',
    branch: `feat-${number}`,
    base: 'main',
    head_sha: `sha-${number}`,
    additions: 0,
    deletions: 0,
    files_count: 0,
    status: 'open',
    opened_at: '2026-11-01T10:00:00.000Z',
    updated_at: '2026-11-02T10:00:00.000Z',
    ...overrides,
  } as PrMeta;
}

d('PullRepository (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let repoId: string;
  let repo: PullRepository;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [row] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'sync-test', fullName: 'acme/sync-test' })
      .returning();
    repoId = row!.id;
    repo = new PullRepository(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const rowsFor = () =>
    pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.repoId, repoId));

  it('findRepo is workspace-scoped', async () => {
    expect(await repo.findRepo(workspaceId, repoId)).toEqual({ id: repoId, owner: 'acme', name: 'sync-test' });
    expect(await repo.findRepo('00000000-0000-0000-0000-000000000000', repoId)).toBeUndefined();
  });

  it('upserts a batch, then refreshes changed fields without touching diff stats', async () => {
    await repo.upsertFromGitHub(workspaceId, repoId, [pr(1), pr(2)]);
    expect((await rowsFor()).map((r) => r.number).sort()).toEqual([1, 2]);

    const [one] = (await rowsFor()).filter((r) => r.number === 1);
    await repo.updateDiffStats(one!.id, { additions: 5, deletions: 3, filesCount: 2 });

    await repo.upsertFromGitHub(workspaceId, repoId, [
      pr(1, { title: 'Renamed', head_sha: 'sha-new', status: 'merged', additions: 0 }),
    ]);
    const rows = await rowsFor();
    expect(rows).toHaveLength(2);
    const updated = rows.find((r) => r.number === 1)!;
    expect(updated.title).toBe('Renamed');
    expect(updated.headSha).toBe('sha-new');
    expect(updated.status).toBe('merged');
    expect([updated.additions, updated.deletions, updated.filesCount]).toEqual([5, 3, 2]);
    expect(updated.openedAt?.toISOString()).toBe('2026-11-01T10:00:00.000Z');
  });

  it('tolerates the same PR number twice in one batch (last one wins)', async () => {
    await repo.upsertFromGitHub(workspaceId, repoId, [pr(3, { title: 'old' }), pr(3, { title: 'new' })]);
    const three = (await rowsFor()).filter((r) => r.number === 3);
    expect(three).toHaveLength(1);
    expect(three[0]!.title).toBe('new');
  });

  it('an empty batch is a no-op', async () => {
    const before = (await rowsFor()).length;
    await repo.upsertFromGitHub(workspaceId, repoId, []);
    expect(await rowsFor()).toHaveLength(before);
  });

  it('listMissingDiffStats returns only zeroed PRs, capped by limit', async () => {
    const missing = await repo.listMissingDiffStats(repoId, 10);
    expect(missing.map((m) => m.number).sort()).toEqual([2, 3]);
    expect(await repo.listMissingDiffStats(repoId, 1)).toHaveLength(1);
  });

  it('markPolled stamps last_polled_at', async () => {
    const at = new Date('2026-12-01T12:00:00.000Z');
    await repo.markPolled(repoId, at);
    const [row] = await pg.handle.db.select().from(t.repos).where(eq(t.repos.id, repoId));
    expect(row!.lastPolledAt?.toISOString()).toBe(at.toISOString());
  });
});
