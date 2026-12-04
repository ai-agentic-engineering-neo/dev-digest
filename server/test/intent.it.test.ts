import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DERIVATION = {
  intent: 'Add rate limiting to public API endpoints.',
  in_scope: ['Add middleware'],
  out_of_scope: ['Authentication changes'],
  risk_areas: [{ kind: 'dependency', label: 'New dependency: ioredis' }],
  self_confidence: 0.8,
  basis: 'issue #12 + spec',
};

/**
 * M3 — intent HTTP surface over a real Postgres: GET (null) → derive (one LLM
 * call, persisted) → derive again (cache) → force → head moves → GET stale.
 */
d('M3 intent (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let llm: MockLLMProvider;
  let git: MockGitClient;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    llm = new MockLLMProvider('anthropic', { structuredBySchema: { IntentDerivation: DERIVATION } });
    git = new MockGitClient({ files: { 'docs/rl.md': '# Rate limiting\nLimit /api/public.' } });
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        embedder: new MockEmbedder(),
        git,
        github: new MockGitHubClient(),
        llm: { openrouter: llm },
      },
    });
  }

  it('GET → derive → cache → force → stale after the head moves', async () => {
    const app = await makeApp();
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'intent-it', fullName: 'acme/intent-it' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId, repoId: repo!.id, number: 50, title: 'Add rate limiting', author: 'a', branch: 'feat/rl',
        base: 'main', headSha: 'a1b2c3d', additions: 1, deletions: 0, filesCount: 1, status: 'needs_review',
        body: 'Closes #12. Spec: docs/rl.md — see https://notion.so/team/rl for background.',
      })
      .returning();

    const empty = await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/intent` });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toBeNull();

    const derived = await app.inject({ method: 'POST', url: `/pulls/${pr!.id}/intent/derive`, payload: {} });
    expect(derived.statusCode).toBe(200);
    expect(derived.json()).toMatchObject({
      pr_id: pr!.id,
      intent: DERIVATION.intent,
      confidence: 'high',
      confidence_score: 0.8,
      head_sha: 'a1b2c3d',
      stale: false,
      provider: 'openrouter',
      model: 'anthropic/claude-haiku-5.5',
      cost_usd: 0.001,
    });
    const sources = derived.json().sources as { kind: string; ref: string; status: string }[];
    expect(sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'issue', ref: '#12', status: 'used' }),
        expect.objectContaining({ kind: 'spec', ref: 'docs/rl.md', status: 'used' }),
        expect.objectContaining({ ref: 'notion.so/team/rl', status: 'not_fetched' }),
      ]),
    );
    expect(git.readsAt).toEqual([{ ref: 'a1b2c3d', path: 'docs/rl.md' }]);

    // Same head + inputs → cache, no LLM call. force → re-derive.
    await app.inject({ method: 'POST', url: `/pulls/${pr!.id}/intent/derive` });
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);
    await app.inject({ method: 'POST', url: `/pulls/${pr!.id}/intent/derive`, payload: { force: true } });
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(2);

    const [row] = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr!.id));
    expect(row).toMatchObject({ headSha: 'a1b2c3d', confidence: 'high', model: 'anthropic/claude-haiku-5.5' });
    expect(row!.inputsHash).toMatch(/^[0-9a-f]{8}$/);

    await pg.handle.db.update(t.pullRequests).set({ headSha: 'ffff000' }).where(eq(t.pullRequests.id, pr!.id));
    const stale = (await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/intent` })).json();
    expect(stale.stale).toBe(true);

    expect((await app.inject({ method: 'GET', url: '/pulls/00000000-0000-0000-0000-000000000000/intent' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/intent' })).statusCode).toBeGreaterThanOrEqual(400);
    await app.close();
  });
});
