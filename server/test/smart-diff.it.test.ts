/**
 * M3 Smart Diff route against the seeded PR #482 on a real Postgres. The LLM and
 * GitHub mocks record every call: the route must make none.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { SmartDiff } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('smart-diff route (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let prId: string;
  const llm = new MockLLMProvider('openai');
  const github = new MockGitHubClient();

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
      },
    });
    const [pr] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.number, 482));
    prId = pr!.id;
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('answers 200 with the SmartDiff contract: five groups, src/config.ts in core with line 12', async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = SmartDiff.parse(res.json());
    expect(body.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    const config = body.groups[0]!.files.find((f) => f.path === 'src/config.ts');
    expect(config?.finding_lines).toContain(12);
  });

  it('answers 404 for an unknown PR and 422 for a malformed id', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    expect((await app.inject({ method: 'GET', url: `/pulls/${id}/smart-diff` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/smart-diff' })).statusCode).toBe(422);
  });

  it('made no model call and no GitHub call', () => {
    expect(llm.calls).toHaveLength(0);
    expect(github.calls).toHaveLength(0);
  });
});
