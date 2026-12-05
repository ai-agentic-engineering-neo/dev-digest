/**
 * GET /repos/:id/pulls/by-number/:number (M4 B3): an imported PR's identity,
 * read from the DB only. The GitHub client is a proxy that records and throws
 * on any method use, and secrets are empty, so a GitHub call fails the test.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { GitHubClient, PullRef } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/** Any GitHub method use is recorded and throws. */
function forbiddenGitHub(calls: string[]): GitHubClient {
  return new Proxy({} as GitHubClient, {
    get(_target, prop) {
      if (prop === 'then') return undefined; // not a thenable
      return () => {
        calls.push(String(prop));
        throw new Error(`GitHub must not be called (${String(prop)})`);
      };
    },
  });
}

async function insertRepoWithPr(db: PgFixture['handle']['db'], workspaceId: string, name: string) {
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 42,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      branch: 'feat/rl',
      base: 'main',
      headSha: 'deadbeef',
      status: 'open',
    })
    .returning();
  return { repo: repo!, pr: pr! };
}

d('GET /repos/:id/pulls/by-number/:number (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  const ghCalls: string[] = [];

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { secrets: new MockSecretsProvider({}), github: forbiddenGitHub(ghCalls) },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('returns the imported PR as a PullRef without calling GitHub', async () => {
    const { repo, pr } = await insertRepoWithPr(pg.handle.db, workspaceId, 'by-number-hit');
    const res = await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls/by-number/42` });
    expect(res.statusCode).toBe(200);
    expect(res.json<PullRef>()).toEqual({
      id: pr.id,
      repo_id: repo.id,
      number: 42,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      head_sha: 'deadbeef',
      status: 'open',
    });
    expect(ghCalls).toEqual([]);
  });

  it('404s with the ApiErrorBody envelope for an unknown number', async () => {
    const { repo } = await insertRepoWithPr(pg.handle.db, workspaceId, 'by-number-miss');
    const res = await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls/by-number/43` });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({
      error: { code: 'not_found', message: 'Pull request not found' },
    });
    expect(ghCalls).toEqual([]);
  });

  it('404s for an unknown repo', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/repos/00000000-0000-4000-8000-000000000000/pulls/by-number/42',
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'not_found', message: 'Repo not found' } });
  });

  it("404s for another workspace's repo and PR", async () => {
    const [otherWs] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const { repo } = await insertRepoWithPr(pg.handle.db, otherWs!.id, 'by-number-foreign');
    const res = await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls/by-number/42` });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'not_found', message: 'Repo not found' } });
  });

  it.each(['0', '-1', 'abc', '1.5'])('422s for number=%s', async (n) => {
    const { repo } = await insertRepoWithPr(pg.handle.db, workspaceId, `by-number-bad-${n.replace(/\W/g, '_')}`);
    const res = await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls/by-number/${n}` });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: { code: 'validation_error' } });
  });

  it('422s for a non-uuid repo id', async () => {
    const res = await app.inject({ method: 'GET', url: '/repos/not-a-uuid/pulls/by-number/42' });
    expect(res.statusCode).toBe(422);
  });
});
