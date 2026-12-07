/**
 * GET /pulls/:id/blast over a real Postgres (Testcontainers): the whole route through the real
 * repo-intel facade, validated by the shared `BlastRadius` contract, scoped by workspace.
 * The index rows are inserted by hand; nothing is indexed, cloned or sent to a model.
 * (Docker only; the dev database is never touched: the app gets the container's db.)
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { BlastRadius } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[blast] Docker not available: skipping integration tests.');
}

const GHOST = '00000000-0000-4000-8000-000000000000';

d('GET /pulls/:id/blast (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let repoId: string;
  let prId: string;
  let foreignPrId: string;
  const apps: FastifyInstance[] = [];

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    workspaceId = ws!.id;

    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'blast', fullName: 'acme/blast' })
      .returning();
    repoId = repo!.id;
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: 1,
        title: 'Change helper',
        author: 'dev',
        branch: 'feat/x',
        base: 'main',
        headSha: 'head1',
      })
      .returning();
    prId = pr!.id;
    await db.insert(t.prFiles).values({ prId, path: 'src/helpers.ts', additions: 1, deletions: 0 });

    // The index of `acme/blast` at sha "abc": helper is declared in helpers.ts, called from a.ts and b.ts
    // (and once from its own file, which must not count as a caller).
    await db.insert(t.repoIndexState).values({
      repoId,
      status: 'full',
      lastIndexedSha: 'abc',
      indexerVersion: 1,
      filesIndexed: 3,
    });
    await db.insert(t.symbols).values({
      repoId,
      path: 'src/helpers.ts',
      name: 'helper',
      kind: 'function',
      line: 1,
      endLine: 5,
      exported: true,
    });
    await db.insert(t.references).values([
      { repoId, fromPath: 'src/a.ts', toSymbol: 'helper', line: 10, declFile: 'src/helpers.ts' },
      { repoId, fromPath: 'src/b.ts', toSymbol: 'helper', line: 20, declFile: 'src/helpers.ts' },
      { repoId, fromPath: 'src/helpers.ts', toSymbol: 'helper', line: 99, declFile: 'src/helpers.ts' },
    ]);
    await db.insert(t.fileRank).values(
      [
        ['src/a.ts', 0.9],
        ['src/b.ts', 0.5],
        ['src/helpers.ts', 0.7],
      ].map(([filePath, rank]) => ({
        repoId,
        filePath: filePath as string,
        pagerank: rank as number,
        hotness: 0,
        rank: rank as number,
        percentile: 50,
      })),
    );
    await db.insert(t.fileFacts).values({
      repoId,
      filePath: 'src/a.ts',
      endpoints: ['GET /x'],
      crons: ['nightly'],
    });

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
        headSha: 'head2',
      })
      .returning();
    foreignPrId = foreignPr!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  async function makeApp(overrides: { repoIntel?: RepoIntel } = {}): Promise<FastifyInstance> {
    const app = await buildApp({
      config: loadConfig({
        ...process.env,
        NODE_ENV: 'test',
        REPO_INTEL_ENABLED: 'true',
      } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        github: new MockGitHubClient(),
        secrets: new MockSecretsProvider(),
        ...overrides,
      },
    });
    apps.push(app);
    return app;
  }

  it('answers the BlastRadius contract: callers with lines, endpoints and crons, indexed sha, no own-file caller', async () => {
    const app = await makeApp();

    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/blast` });

    expect(res.statusCode).toBe(200);
    // The response schema must pass every field through: parse the body as the client does.
    const body = BlastRadius.parse(res.json());
    expect(body.changed_symbols).toEqual([
      { file: 'src/helpers.ts', name: 'helper', kind: 'function' },
    ]);
    expect(body.downstream).toHaveLength(1);
    const group = body.downstream[0]!;
    expect(group.symbol).toBe('helper');
    expect(group.callers.map((c) => `${c.file}:${c.line}`)).toEqual(['src/a.ts:10', 'src/b.ts:20']);
    expect(group.callers.every((c) => c.file !== 'src/helpers.ts')).toBe(true);
    expect(group.endpoints_affected).toEqual(['GET /x']);
    expect(group.crons_affected).toEqual(['nightly']);
    expect(body.indexed_sha).toBe('abc');
    expect(body.degraded).toBe(false);
    expect(body.reason).toBeUndefined();
    expect(body.summary).toBe('1 changed symbol · 2 callers · 1 endpoint · 1 cron');
  });

  it('reports a partial index as degraded with index_partial, with the data still there', async () => {
    const { db } = pg.handle;
    await db.update(t.repoIndexState).set({ status: 'partial' }).where(eq(t.repoIndexState.repoId, repoId));
    try {
      const app = await makeApp();
      const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/blast` });

      expect(res.statusCode).toBe(200);
      const body = BlastRadius.parse(res.json());
      expect(body.degraded).toBe(true);
      expect(body.reason).toBe('index_partial');
      expect(body.indexed_sha).toBe('abc');
      expect(body.downstream[0]!.callers).toHaveLength(2);
    } finally {
      await db.update(t.repoIndexState).set({ status: 'full' }).where(eq(t.repoIndexState.repoId, repoId));
    }
  });

  it('answers 404 not_found for an unknown PR id', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${GHOST}/blast` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });

  it('answers 404 not_found for a PR of another workspace, without leaking it', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${foreignPrId}/blast` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    expect(res.body).not.toContain('Foreign');
    expect(res.body).not.toContain('acme/foreign');
  });

  // Project convention (decided by the coordinator): the global handler maps a failed `IdParams`
  // to 422 `validation_error`, so the plan's 400 (AC-15) became 422.
  it('answers 422 validation_error for an id that is not a uuid', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/pulls/abc/blast' });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('validation_error');
  });

  it('asks the repo-intel facade exactly once per request', async () => {
    const calls: Array<{ repoId: string; files: string[] }> = [];
    const fake = {
      async getBlastRadius(id: string, files: string[]) {
        calls.push({ repoId: id, files });
        return {
          changedSymbols: [{ file: 'src/helpers.ts', name: 'helper', kind: 'function' }],
          callers: [{ file: 'src/z.ts', symbol: 'zed', viaSymbol: 'helper', line: 3, rank: 1 }],
          impactedEndpoints: [],
          degraded: false,
          indexedSha: 'fake-sha',
        };
      },
    } as unknown as RepoIntel;
    const app = await makeApp({ repoIntel: fake });

    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/blast` });

    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([{ repoId, files: ['src/helpers.ts'] }]);
    const body = BlastRadius.parse(res.json());
    expect(body.indexed_sha).toBe('fake-sha');
    expect(body.downstream[0]!.callers).toEqual([{ name: 'zed', file: 'src/z.ts', line: 3 }]);
  });
});
