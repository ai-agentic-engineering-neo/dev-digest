/**
 * M5 PR Brief routes on a real Postgres (server AC-1, AC-2, AC-4, AC-7, AC-34).
 * TDD: fails until S1/S6 add the contract, the module and its routes. LLM and GitHub are mocks that
 * record every call.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { BriefResponse, type PrBrief } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const GENERATION = {
  summary: 'Paginates invoices.',
  risks: [{ kind: 'api_contract', title: 'Response shape', explanation: 'Amounts change to cents.', severity: 'high', file_refs: ['src/api/invoices.ts'] }],
  review_focus: [{ file: 'src/api/invoices.ts', line: 1, reason: 'Entry point' }],
};

d('brief routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let prId: string; // #484 — the seeded demo PR that has no seeded brief
  let headSha: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [pr] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.number, 484));
    prId = pr!.id;
    headSha = pr!.headSha;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    const openai = new MockLLMProvider('openai', { structuredBySchema: { PrBriefGeneration: GENERATION } });
    const anthropic = new MockLLMProvider('anthropic', { structuredBySchema: { PrBriefGeneration: GENERATION } });
    const github = new MockGitHubClient();
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    const app = buildApp({
      config,
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        github,
        llm: { openrouter: openai, openai, anthropic },
      },
    });
    return app.then((a) => ({ app: a, openai, anthropic, github }));
  }

  const clearBrief = () => pg.handle.db.delete(t.prBrief).where(eq(t.prBrief.prId, prId));

  const stored = (over: Partial<PrBrief> = {}): PrBrief => ({
    summary: 'Stored brief',
    risks: [],
    review_focus: [],
    head_sha: headSha,
    generated_at: '2026-12-06T10:00:00.000Z',
    provider: 'openai',
    model: 'gpt-4.1',
    missing: [],
    trimmed: [],
    ...over,
  });

  it('server AC-1: no stored brief answers 200 { brief: null, stale: false }', async () => {
    await clearBrief();
    const { app } = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null, stale: false });
    await app.close();
  });

  it('server AC-1: a row with the old shape { intent, blast, risks, history } reads as no brief, with no LLM or GitHub call', async () => {
    await clearBrief();
    await pg.handle.db.insert(t.prBrief).values({
      prId,
      json: { intent: { intent: 'x', in_scope: [], out_of_scope: [] }, blast: { changed_symbols: [], downstream: [], summary: '' }, risks: { risks: [] }, history: { history: [] } },
    });
    const { app, openai, anthropic, github } = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null, stale: false });
    expect(openai.calls).toHaveLength(0);
    expect(anthropic.calls).toHaveLength(0);
    expect(github.calls).toHaveLength(0);
    await app.close();
  });

  it('server AC-2 and AC-34: a stored brief is returned with 0 LLM and 0 GitHub calls and parses BriefResponse', async () => {
    await clearBrief();
    await pg.handle.db.insert(t.prBrief).values({ prId, json: stored() });
    const { app, openai, anthropic, github } = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(res.statusCode).toBe(200);
    const body = BriefResponse.parse(res.json());
    expect(body.stale).toBe(false);
    expect(body.brief?.summary).toBe('Stored brief');
    expect(openai.calls).toHaveLength(0);
    expect(anthropic.calls).toHaveLength(0);
    expect(github.calls).toHaveLength(0);
    await app.close();
  });

  it('server AC-3: a different stored head SHA is returned with stale: true', async () => {
    await clearBrief();
    await pg.handle.db.insert(t.prBrief).values({ prId, json: stored({ head_sha: 'old-sha' }) });
    const { app, openai } = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(BriefResponse.parse(res.json()).stale).toBe(true);
    expect(openai.calls).toHaveLength(0);
    await app.close();
  });

  it('server AC-4: an unknown PR id answers 404 on GET and POST', async () => {
    const { app } = await makeApp();
    const id = '00000000-0000-4000-8000-000000000000';
    expect((await app.inject({ method: 'GET', url: `/pulls/${id}/brief` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/pulls/${id}/brief`, payload: {} })).statusCode).toBe(404);
    await app.close();
  });

  it('server AC-7: with no workspace override the openai mock receives gpt-4.1', async () => {
    await clearBrief();
    const { app, openai, anthropic } = await makeApp();
    const res = await app.inject({ method: 'POST', url: `/pulls/${prId}/brief`, payload: {} });
    expect(res.statusCode).toBe(200);
    const body = BriefResponse.parse(res.json());
    expect(body).toMatchObject({ stale: false });
    expect(body.brief?.head_sha).toBe(headSha);
    const calls = openai.calls.filter((c) => c.method === 'completeStructured');
    expect(calls).toHaveLength(1);
    expect((calls[0]!.req as { model: string }).model).toBe('gpt-4.1');
    expect(anthropic.calls).toHaveLength(0);
    await app.close();
  });

  it('server AC-7: with feature_models.risk_brief set to anthropic / claude-test only the anthropic mock is called', async () => {
    await clearBrief();
    const { app, openai, anthropic } = await makeApp();
    const put = await app.inject({
      method: 'PUT',
      url: '/settings',
      payload: { feature_models: { risk_brief: { provider: 'anthropic', model: 'claude-test' } } },
    });
    expect(put.statusCode).toBe(200);
    const res = await app.inject({ method: 'POST', url: `/pulls/${prId}/brief`, payload: {} });
    expect(res.statusCode).toBe(200);
    expect(BriefResponse.parse(res.json()).brief?.model).toBe('claude-test');
    const calls = anthropic.calls.filter((c) => c.method === 'completeStructured');
    expect(calls).toHaveLength(1);
    expect((calls[0]!.req as { model: string }).model).toBe('claude-test');
    expect(openai.calls).toHaveLength(0);
    await app.inject({ method: 'PUT', url: '/settings', payload: { feature_models: {} } });
    await app.close();
  });

  it('server AC-34: a POST works without a body and a later GET returns the stored brief with no further call', async () => {
    await clearBrief();
    const { app, openai } = await makeApp();
    const post = await app.inject({ method: 'POST', url: `/pulls/${prId}/brief` });
    expect(post.statusCode).toBe(200);
    BriefResponse.parse(post.json());
    const before = openai.calls.length;
    const get = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(BriefResponse.parse(get.json()).brief?.summary).toBe('Paginates invoices.');
    expect(openai.calls).toHaveLength(before);
    await app.close();
  });
});
