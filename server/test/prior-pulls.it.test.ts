/**
 * GET /pulls/:id/history over a real Postgres (Testcontainers): the whole route with the real
 * Drizzle reader and the GitHub source over `MockGitHubClient`, validated by the shared `PrHistory`
 * contract and scoped by workspace. No network and no real keys: GitHub is the mock, secrets are
 * `MockSecretsProvider`. (Docker only; the dev database is never touched: the app gets the
 * container's db.)
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { PrHistory } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[prior-pulls] Docker not available: skipping integration tests.');
}

const GHOST = '00000000-0000-4000-8000-000000000000';

/** The history of the two changed files of PR #7 on `main`. */
const HISTORY = {
  'src/a.ts': [
    { number: 3, title: 'Fix limiter', author: 'alice', merged_at: '2026-03-01T10:00:00Z' },
    { number: 7, title: 'This very PR', author: 'dev', merged_at: '2026-03-09T10:00:00Z' },
    { number: 5, title: 'Never merged', author: 'bob', merged_at: null },
  ],
  'src/b.ts': [{ number: 3, title: 'Fix limiter', author: 'alice', merged_at: '2026-03-01T10:00:00Z' }],
};

d('GET /pulls/:id/history (Testcontainers pg)', () => {
  let pg: PgFixture;
  let prId: string;
  let emptyPrId: string;
  let foreignPrId: string;
  const apps: FastifyInstance[] = [];

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    const workspaceId = ws!.id;

    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'history', fullName: 'acme/history' })
      .returning();
    const repoId = repo!.id;
    const mkPr = (number: number, base: string, headSha: string) =>
      db
        .insert(t.pullRequests)
        .values({ workspaceId, repoId, number, title: `PR ${number}`, author: 'dev', branch: 'feat/x', base, headSha })
        .returning();
    const [pr] = await mkPr(7, 'main', 'head7');
    prId = pr!.id;
    await db.insert(t.prFiles).values([
      { prId, path: 'src/a.ts', additions: 1, deletions: 0 },
      { prId, path: 'src/b.ts', additions: 1, deletions: 0 },
    ]);
    // A PR whose page was never opened: no stored files.
    const [empty] = await mkPr(8, 'main', 'head8');
    emptyPrId = empty!.id;

    // A PR of another workspace.
    const [foreignRepo] = await db
      .insert(t.repos)
      .values({ workspaceId: other!.id, owner: 'acme', name: 'foreign', fullName: 'acme/foreign' })
      .returning();
    const [foreignPr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: other!.id,
        repoId: foreignRepo!.id,
        number: 1,
        title: 'Foreign',
        author: 'dev',
        branch: 'feat/y',
        base: 'main',
        headSha: 'head9',
      })
      .returning();
    foreignPrId = foreignPr!.id;
    await db.insert(t.prFiles).values({ prId: foreignPrId, path: 'src/a.ts', additions: 1, deletions: 0 });
  });
  afterAll(async () => {
    await pg?.stop();
  });
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  /** Without `github` the app has no GitHub override and `MockSecretsProvider()` has no token. */
  async function makeApp(github?: MockGitHubClient): Promise<FastifyInstance> {
    const app = await buildApp({
      config: loadConfig({
        ...process.env,
        NODE_ENV: 'test',
        REPO_INTEL_ENABLED: 'true',
      } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        secrets: new MockSecretsProvider(),
        ...(github ? { github } : {}),
      },
    });
    apps.push(app);
    return app;
  }

  const touching = (github: MockGitHubClient) =>
    github.reads.filter((r) => r.method === 'listPullsTouchingFiles');

  it('answers the PrHistory contract: merged PRs only, the PR itself left out, one GitHub call on the base', async () => {
    const github = new MockGitHubClient({ history: HISTORY });
    const app = await makeApp(github);

    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/history` });

    expect(res.statusCode).toBe(200);
    // The response schema must pass every field through: parse the body as the client does.
    const body = PrHistory.parse(res.json());
    expect(body.history).toEqual([
      {
        pr_number: 3,
        title: 'Fix limiter',
        merged_at: '2026-03-01T10:00:00Z',
        author: 'alice',
        files_overlap: ['src/a.ts', 'src/b.ts'],
        notes: '',
      },
    ]);

    const calls = touching(github);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ ref: 'main', paths: ['src/a.ts', 'src/b.ts'] });
    expect(JSON.stringify(calls[0])).toContain('acme');
    // Read only: nothing is written to GitHub.
    expect(github.posted).toEqual([]);
    expect(github.createdComments).toEqual([]);
    expect(github.openedPrs).toEqual([]);
    expect(github.committed).toEqual([]);
  });

  it('answers { history: [] } for a PR without stored files and does not call GitHub', async () => {
    const github = new MockGitHubClient({ history: HISTORY });
    const app = await makeApp(github);

    const res = await app.inject({ method: 'GET', url: `/pulls/${emptyPrId}/history` });

    expect(res.statusCode).toBe(200);
    expect(PrHistory.parse(res.json())).toEqual({ history: [] });
    expect(github.reads).toEqual([]);
  });

  it('answers 404 not_found for an unknown PR id', async () => {
    const github = new MockGitHubClient({ history: HISTORY });
    const app = await makeApp(github);
    const res = await app.inject({ method: 'GET', url: `/pulls/${GHOST}/history` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    expect(github.reads).toEqual([]);
  });

  it('answers 404 not_found for a PR of another workspace, without leaking it or calling GitHub', async () => {
    const github = new MockGitHubClient({ history: HISTORY });
    const app = await makeApp(github);
    const res = await app.inject({ method: 'GET', url: `/pulls/${foreignPrId}/history` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    expect(res.body).not.toContain('Foreign');
    expect(res.body).not.toContain('acme/foreign');
    expect(github.reads).toEqual([]);
  });

  // The global handler maps a failed `IdParams` to 422 `validation_error` (server/insights.md).
  it('answers 422 validation_error for an id that is not a uuid', async () => {
    const app = await makeApp(new MockGitHubClient({ history: HISTORY }));
    const res = await app.inject({ method: 'GET', url: '/pulls/abc/history' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('validation_error');
  });

  it('answers 400 github_unavailable when there is no GitHub token', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/history` });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('github_unavailable');
  });

  it('answers 502 external_service_error for any other GitHub failure, without its text', async () => {
    class FailingGitHub extends MockGitHubClient {
      override async listPullsTouchingFiles(): Promise<never> {
        throw Object.assign(new Error('secret-ish token ghp_leak'), { status: 403 });
      }
    }
    const app = await makeApp(new FailingGitHub());

    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/history` });

    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('external_service_error');
    expect(res.body).not.toContain('secret-ish');
    expect(res.body).not.toContain('ghp_leak');
  });

  it('does not make GET /pulls/:id/blast call GitHub (AC-C10)', async () => {
    const github = new MockGitHubClient({ history: HISTORY });
    const app = await makeApp(github);

    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/blast` });

    expect(res.statusCode).toBe(200);
    expect(touching(github)).toHaveLength(0);
    expect(github.reads).toEqual([]);
  });
});
