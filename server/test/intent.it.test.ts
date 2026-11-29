/**
 * M3: the `pr_intent` table end to end: the migration applies, every column
 * round-trips, and `total_cost_usd` accumulates across saves.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { IntentRepository } from '../src/modules/intent/repository.js';
import type { NewIntentRecord } from '../src/modules/intent/ports.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('IntentRepository (Testcontainers pg)', () => {
  let pg: PgFixture;
  let store: IntentRepository;
  let prId: string;

  const record = (over: Partial<NewIntentRecord> = {}): NewIntentRecord => ({
    prId,
    status: 'ready',
    intent: 'Rate limit the API.',
    inScope: ['limiter'],
    outOfScope: ['auth'],
    changeType: 'feature',
    confidence: 'explicit',
    sources: [
      { kind: 'doc', label: 'docs/x.md', url: 'https://github.com/acme/api/blob/b/docs/x.md', ref: 'h', fetched: true, chars: 10, note: null },
    ],
    inputHash: 'hash1',
    headSha: 'h',
    provider: 'openrouter',
    model: 'openai/gpt-4.1-mini',
    tokensIn: 1200,
    tokensOut: 180,
    costUsd: 0.0004,
    error: null,
    riskAreas: [{ kind: 'dependency', label: 'New dependency: ioredis', paths: ['package.json'] }],
    ...over,
  });

  beforeAll(async () => {
    pg = await startPg();
    const db = pg.handle.db;
    store = new IntentRepository(db);
    const [ws] = await db.insert(t.workspaces).values({ name: 'ws' }).returning();
    const [r] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'api', fullName: 'acme/api' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({ workspaceId: ws!.id, repoId: r!.id, number: 1, title: 'x', author: 'a', branch: 'b', base: 'main', headSha: 'h' })
      .returning();
    prId = pr!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('round-trips every column', async () => {
    expect(await store.get(prId)).toBeUndefined();
    const saved = await store.save(record());
    expect(saved).toMatchObject({
      pr_id: prId,
      status: 'ready',
      intent: 'Rate limit the API.',
      in_scope: ['limiter'],
      out_of_scope: ['auth'],
      change_type: 'feature',
      confidence: 'explicit',
      input_hash: 'hash1',
      head_sha: 'h',
      provider: 'openrouter',
      model: 'openai/gpt-4.1-mini',
      tokens_in: 1200,
      tokens_out: 180,
      cost_usd: 0.0004,
      total_cost_usd: 0.0004,
      error: null,
      risk_areas: [{ kind: 'dependency', label: 'New dependency: ioredis', paths: ['package.json'] }],
    });
    expect(saved.sources[0]!.label).toBe('docs/x.md');
    expect(Number.isNaN(Date.parse(saved.created_at))).toBe(false);
    expect(await store.get(prId)).toEqual(saved);
  });

  it('overwrites the record and accumulates total_cost_usd (null counts as 0)', async () => {
    const second = await store.save(record({ costUsd: 0.0006, intent: 'Second.' }));
    expect(second.intent).toBe('Second.');
    expect(second.cost_usd).toBe(0.0006);
    expect(second.total_cost_usd).toBeCloseTo(0.001, 10);

    const failed = await store.save(
      record({ status: 'failed', intent: '', inScope: [], outOfScope: [], costUsd: null, error: 'boom', changeType: 'unknown', confidence: 'weak' }),
    );
    expect(failed).toMatchObject({ status: 'failed', error: 'boom', cost_usd: null });
    expect(failed.total_cost_usd).toBeCloseTo(0.001, 10);
  });
});

d('pr_intent risk_areas default (Testcontainers pg)', () => {
  it('a row inserted without risk_areas reads back []', async () => {
    const pg = await startPg();
    try {
      const db = pg.handle.db;
      const [ws] = await db.insert(t.workspaces).values({ name: 'ws' }).returning();
      const [r] = await db
        .insert(t.repos)
        .values({ workspaceId: ws!.id, owner: 'acme', name: 'api', fullName: 'acme/api' })
        .returning();
      const [pr] = await db
        .insert(t.pullRequests)
        .values({ workspaceId: ws!.id, repoId: r!.id, number: 1, title: 'x', author: 'a', branch: 'b', base: 'main', headSha: 'h' })
        .returning();
      await db.insert(t.prIntent).values({ prId: pr!.id, intent: 'old row' });
      expect((await new IntentRepository(db).get(pr!.id))!.risk_areas).toEqual([]);
    } finally {
      await pg.stop();
    }
  });
});

d('intent routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let prId: string;
  const llm = new MockLLMProvider('openai', {
    structuredBySchema: {
      IntentClassification: { intent: 'Why.', in_scope: ['a'], out_of_scope: [], change_type: 'bugfix', unclear: false, risk_areas: [] },
    },
  });

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({
      config,
      db: pg.handle.db,
      overrides: { github: new MockGitHubClient(), llm: { openrouter: llm } },
    });
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'api', fullName: 'acme/api' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({ workspaceId: ws!.id, repoId: r!.id, number: 9, title: 'Fix it', author: 'a', branch: 'fix/it', base: 'main', headSha: 'h1', body: 'Fixes a crash on empty input in the parser, which broke every import of an empty export file.' })
      .returning();
    prId = pr!.id;
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('GET answers the contract shape with no intent yet and makes no LLM call', async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/intent` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ intent: null, stale: false });
    expect(llm.calls).toHaveLength(0);
  });

  it('POST recompute classifies once and GET then returns the stored record', async () => {
    const post = await app.inject({ method: 'POST', url: `/pulls/${prId}/intent/recompute` });
    expect(post.statusCode).toBe(200);
    expect(post.json().intent).toMatchObject({ status: 'ready', change_type: 'bugfix', confidence: 'inferred' });
    expect(llm.calls).toHaveLength(1);
    const get = await app.inject({ method: 'GET', url: `/pulls/${prId}/intent` });
    expect(get.json()).toEqual({ intent: post.json().intent, stale: false });
    expect(llm.calls).toHaveLength(1);
  });

  it('answers 404 for an unknown PR on both routes', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    expect((await app.inject({ method: 'GET', url: `/pulls/${id}/intent` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/pulls/${id}/intent/recompute` })).statusCode).toBe(404);
  });
});
