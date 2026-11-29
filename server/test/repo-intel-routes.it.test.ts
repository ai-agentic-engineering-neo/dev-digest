import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

/** The response schemas must pass every field of the real facade through. */
d('repo-intel routes', () => {
  let pg: PgFixture;
  let repoId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'intel', fullName: 'acme/intel' })
      .returning();
    repoId = repo!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const makeApp = () =>
    buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });

  it('index-state: the synthesised fallback, then a persisted row', async () => {
    const app = await makeApp();
    const url = `/repos/${repoId}/index-state`;
    const empty = await app.inject({ method: 'GET', url });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toMatchObject({
      repoId,
      status: 'degraded',
      reason: 'no_data',
      updatedAt: new Date(0).toISOString(),
      degraded: true,
      degradedReason: 'no_data',
    });

    const updatedAt = new Date('2026-01-02T03:04:05.000Z');
    await pg.handle.db.insert(t.repoIndexState).values({
      repoId,
      status: 'full',
      filesIndexed: 3,
      filesSkipped: 1,
      lastIndexedSha: 'abc',
      indexerVersion: 7,
      updatedAt,
      stats: { durationMs: 12, reason: 'sha_unchanged' },
    });
    const full = await app.inject({ method: 'GET', url });
    expect(full.statusCode).toBe(200);
    expect(full.json()).toEqual({
      repoId,
      status: 'full',
      filesIndexed: 3,
      filesSkipped: 1,
      durationMs: 12,
      reason: 'sha_unchanged',
      lastIndexedSha: 'abc',
      indexerVersion: 7,
      updatedAt: updatedAt.toISOString(),
    });
    await app.close();
  });

  it('resync answers 202 with the job id', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/resync` });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ status: 'accepted', jobId: expect.any(String) });
    // Let the background job settle before the container stops.
    await expect
      .poll(async () => {
        const [job] = await pg.handle.db
          .select()
          .from(t.jobs)
          .where(eq(t.jobs.id, res.json().jobId));
        return job?.status;
      })
      .toMatch(/done|failed/);
    await app.close();
  });
});
