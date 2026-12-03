import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { BlastRadius, BlastRadiusResponse, PrHistory } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockSecretsProvider, MockLLMProvider } from '../src/adapters/mocks.js';
import type { RepoIntel, BlastResult } from '../src/modules/repo-intel/types.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = (env: 'test' | 'development' = 'test') =>
  loadConfig({ ...process.env, NODE_ENV: env } as NodeJS.ProcessEnv);

const VIEW: BlastResult = {
  changedSymbols: [{ file: 'src/lib.ts', name: 'alpha', kind: 'function' }],
  callers: [
    { file: 'src/svc.ts', symbol: 'svc', viaSymbol: 'alpha', via: 'alpha', depth: 1, line: 4, rank: 0.4 },
    { file: 'src/routes.ts', symbol: 'route', viaSymbol: 'alpha', via: 'svc', depth: 2, line: 9, rank: 0.2 },
  ],
  impactedEndpoints: ['GET /x'],
  factsByFile: { 'src/routes.ts': { endpoints: ['GET /x'], crons: [] } },
  degraded: false,
  indexedSha: 'cafebabe',
};

/** Counts getBlastRadius calls; only that facade method is reached by /blast. */
function fakeIntel(result: BlastResult = VIEW) {
  const calls: { repoId: string; files: string[] }[] = [];
  const intel = {
    getBlastRadius: async (repoId: string, files: string[]) => {
      calls.push({ repoId, files });
      return result;
    },
  } as unknown as RepoIntel;
  return { intel, calls };
}

d('GET /pulls/:id/blast and /history (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let prId: string;
  const llm = { openai: new MockLLMProvider('openai'), anthropic: new MockLLMProvider('anthropic') };

  const app = (o: { intel?: RepoIntel; github?: MockGitHubClient; secrets?: MockSecretsProvider; env?: 'test' | 'development' } = {}) =>
    buildApp({
      config: config(o.env),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: '' }),
        llm,
        repoIntel: o.intel ?? fakeIntel().intel,
        ...(o.github ? { github: o.github } : {}),
        ...(o.secrets ? { secrets: o.secrets } : {}),
      },
    });

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'blast-api', fullName: 'acme/blast-api' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId, repoId: repo!.id, number: 12, title: 'T', author: 'a', branch: 'f', base: 'main',
        headSha: 'abc', additions: 0, deletions: 0, filesCount: 1, status: 'needs_review', body: '',
      })
      .returning();
    prId = pr!.id;
    await db.insert(t.prFiles).values([{ prId, path: 'src/lib.ts', additions: 5, deletions: 1, patch: null }]);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('returns a body valid for BlastRadiusResponse and BlastRadius, with one facade read and the changed paths', async () => {
    const { intel, calls } = fakeIntel();
    const a = await app({ intel });
    const res = await a.inject({ method: 'GET', url: `/pulls/${prId}/blast` });
    expect(res.statusCode).toBe(200);
    const body = BlastRadiusResponse.parse(res.json());
    expect(BlastRadius.safeParse(res.json()).success).toBe(true);
    expect(body.downstream[0]!.callers.map((c) => c.depth)).toEqual([1, 2]);
    expect(body.downstream[0]!.endpoints_affected).toEqual(['GET /x']);
    expect(body.ref).toBe('cafebabe');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.files).toEqual(['src/lib.ts']);
    expect(llm.openai.calls).toHaveLength(0);
    await a.close();
  });

  it('reports a degraded index honestly', async () => {
    const { intel } = fakeIntel({ changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true, reason: 'no_data' });
    const a = await app({ intel });
    const body = BlastRadiusResponse.parse((await a.inject({ method: 'GET', url: `/pulls/${prId}/blast` })).json());
    expect(body).toMatchObject({ degraded: true, reason: 'no_data' });
    await a.close();
  });

  it('404 for an unknown PR on both routes, 422 for a non-uuid id', async () => {
    const a = await app({ github: new MockGitHubClient() });
    for (const r of ['blast', 'history']) {
      expect((await a.inject({ method: 'GET', url: `/pulls/${randomUUID()}/${r}` })).statusCode).toBe(404);
      expect((await a.inject({ method: 'GET', url: `/pulls/not-a-uuid/${r}` })).statusCode).toBe(422);
    }
    await a.close();
  });

  it('404 for a PR that belongs to another workspace', async () => {
    const db = pg.handle.db;
    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: other!.id, owner: 'x', name: 'y', fullName: 'x/y' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: other!.id, repoId: repo!.id, number: 1, title: 'T', author: 'a', branch: 'f', base: 'main',
        headSha: 'abc', additions: 0, deletions: 0, filesCount: 0, status: 'needs_review', body: '',
      })
      .returning();
    const a = await app();
    expect((await a.inject({ method: 'GET', url: `/pulls/${pr!.id}/blast` })).statusCode).toBe(404);
    await a.close();
  });

  it('GET /history returns PrHistory without the current PR', async () => {
    const gh = new MockGitHubClient({
      priorPrs: [
        { number: 12, title: 'self', mergedAt: '2026-02-01T00:00:00Z', author: 'a', path: 'src/lib.ts' },
        { number: 3, title: 'older', mergedAt: '2026-01-01T00:00:00Z', author: 'b', path: 'src/lib.ts' },
      ],
    });
    const a = await app({ github: gh });
    const res = await a.inject({ method: 'GET', url: `/pulls/${prId}/history` });
    expect(res.statusCode).toBe(200);
    expect(PrHistory.parse(res.json()).history.map((h) => h.pr_number)).toEqual([3]);
    expect(gh.priorPrQueries[0]).toMatchObject({ branch: 'main', paths: ['src/lib.ts'] });
    await a.close();
  });

  it('GET /history without a GitHub token is 400 github_unavailable', async () => {
    const a = await app({ secrets: new MockSecretsProvider({}) });
    const res = await a.inject({ method: 'GET', url: `/pulls/${prId}/history` });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('github_unavailable');
    await a.close();
  });

  it('GET /history is capped at 30 requests/minute (rate limit on outside NODE_ENV=test)', async () => {
    const a = await app({ github: new MockGitHubClient(), env: 'development' });
    const codes: number[] = [];
    for (let i = 0; i < 31; i++) {
      codes.push((await a.inject({ method: 'GET', url: `/pulls/${prId}/history` })).statusCode);
    }
    expect(codes.slice(0, 30).every((c) => c === 200)).toBe(true);
    expect(codes[30]).toBe(429);
    await a.close();
  });
});
