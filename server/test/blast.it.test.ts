/**
 * M4 Blast route against the seeded PR #482 on a real Postgres, with a fake
 * repo-intel facade. The LLM and GitHub mocks record every call: the route must
 * make none.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { BlastRadius } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { BlastResult, RepoIntel } from '../src/modules/repo-intel/types.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('blast route (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let prId: string;
  let storedPaths: string[];
  const llm = new MockLLMProvider('openai');
  const github = new MockGitHubClient();
  const facadeCalls: { repoId: string; files: string[] }[] = [];
  const answer: BlastResult = {
    changedSymbols: [{ name: 'rateLimit', file: 'src/config.ts', kind: 'function' }],
    callers: [{ file: 'src/server.ts', symbol: 'start', viaSymbol: 'rateLimit', line: 9, rank: 0.5 }],
    impactedEndpoints: ['GET /x'],
    factsByFile: { 'src/server.ts': { endpoints: ['GET /x'], crons: [] } },
  };
  const fakeIntel = {
    getBlastRadius: async (repoId: string, files: string[]) => {
      facadeCalls.push({ repoId, files });
      return answer;
    },
  } as unknown as RepoIntel;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({
      config,
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        github,
        llm: { openrouter: llm, openai: llm, anthropic: llm },
        repoIntel: fakeIntel,
      },
    });
    const [pr] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.number, 482));
    prId = pr!.id;
    const files = await pg.handle.db.select().from(t.prFiles).where(eq(t.prFiles.prId, prId));
    storedPaths = files.map((f) => f.path);
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('answers 200 with the BlastRadius contract and calls the facade once with the stored paths', async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/blast` });
    expect(res.statusCode).toBe(200);
    const body = BlastRadius.parse(res.json());
    expect(body.downstream[0]).toMatchObject({
      symbol: 'rateLimit',
      callers: [{ name: 'start', file: 'src/server.ts', line: 9 }],
      endpoints_affected: ['GET /x'],
    });
    expect(facadeCalls).toHaveLength(1);
    expect([...facadeCalls[0]!.files].sort()).toEqual([...storedPaths].sort());
  });

  it('answers 404 for an unknown PR and 422 for a malformed id', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    expect((await app.inject({ method: 'GET', url: `/pulls/${id}/blast` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/blast' })).statusCode).toBe(422);
  });

  it('made no model call and no GitHub call', () => {
    expect(llm.calls).toHaveLength(0);
    expect(github.calls).toHaveLength(0);
  });

  it('answers degraded no_data without a facade call when the PR has no stored files', async () => {
    await pg.handle.db.delete(t.prFiles).where(eq(t.prFiles.prId, prId));
    const before = facadeCalls.length;
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/blast` });
    expect(res.statusCode).toBe(200);
    expect(BlastRadius.parse(res.json())).toMatchObject({ degraded: true, reason: 'no_data' });
    expect(facadeCalls).toHaveLength(before);
  });
});
