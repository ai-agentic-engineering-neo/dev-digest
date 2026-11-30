import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { DrizzleIntentRepository } from '../src/modules/intent/repository.js';
import * as t from '../src/db/schema.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import type { IntentClassification, PrIntentResponse } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[intent] Docker not available — skipping integration tests.');
}

const PATCH = '@@ -10,3 +10,4 @@ export const config = {\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';
const BODY =
  'Add rate limiting. Closes #471. Plan: docs/rate-plan.md. Ticket: https://acme.atlassian.net/browse/PAY-9?jwt=abc';

const CLASSIFICATION: IntentClassification = {
  summary: 'Adds rate limiting to the public API endpoints.',
  in_scope: ['rate limiter', 'config'],
  out_of_scope: ['auth'],
  confidence: 'high',
  missing_context: ['Ticket PAY-9 text'],
};

/**
 * M3 intent routes, DB-backed: GET/POST /pulls/:id/intent with a mocked model
 * and GitHub. Checks persistence per head SHA, idempotency, force, staleness and
 * that the stored call record carries no prompt text.
 */
d('intent (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp(opts: { online?: boolean } = {}) {
    const llm = new MockLLMProvider('openai', { structuredBySchema: { IntentClassification: CLASSIFICATION } });
    const github = new MockGitHubClient({
      detail: { body: BODY, head_sha: 'a1b2c3d4', files: [{ path: 'src/config.ts', additions: 1, deletions: 0, patch: PATCH }] },
      repoFiles: { 'docs/rate-plan.md': '# Rate plan\nLimit /public/* to 100 rpm.' },
    });
    const app = buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        // No real keys: only the injected mocks can answer.
        secrets: new MockSecretsProvider({}),
        embedder: new MockEmbedder(),
        git: new MockGitClient(),
        llm: { openrouter: llm },
        ...(opts.online === false ? {} : { github }),
      },
    });
    return { app, llm, github };
  }

  async function makePr(body: string | null = BODY) {
    const name = `intent-api-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 482,
        title: 'Add rate limiting',
        author: 'marisa.koch',
        branch: 'feat/rl',
        base: 'main',
        headSha: 'a1b2c3d4',
        status: 'needs_review',
        body,
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/config.ts', additions: 1, deletions: 0, patch: PATCH });
    return pr!;
  }

  const structuredCalls = (llm: MockLLMProvider) => llm.calls.filter((c) => c.method === 'completeStructured');

  it('GET → none; POST derives, persists per head SHA; POST again is idempotent; force re-derives', async () => {
    const { app, llm, github } = makeApp();
    const pr = await makePr();

    const a = await app;
    const empty = await a.inject({ method: 'GET', url: `/pulls/${pr.id}/intent` });
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({ intent: null, stale: false, current_head_sha: 'a1b2c3d4' });

    const derived = await a.inject({ method: 'POST', url: `/pulls/${pr.id}/intent`, payload: {} });
    expect(derived.statusCode).toBe(200);
    const body = derived.json() as PrIntentResponse;
    expect(body.stale).toBe(false);
    const intent = body.intent!;
    expect(intent).toMatchObject({
      pr_id: pr.id,
      head_sha: 'a1b2c3d4',
      summary: CLASSIFICATION.summary,
      in_scope: ['rate limiter', 'config'],
      out_of_scope: ['auth'],
      // high − one unavailable source (the Jira link) = medium
      confidence: 'medium',
      provider: 'openrouter',
      model: 'google/gemini-2.5-flash-lite',
    });
    expect(intent.sources.map((s) => [s.kind, s.ref, s.status])).toEqual([
      ['description', '#482', 'fetched'],
      ['linked_issue', '#471', 'fetched'],
      ['plan', 'docs/rate-plan.md', 'fetched'],
      ['files', '1 file(s)', 'fetched'],
      ['linked_issue', 'https://acme.atlassian.net/browse/PAY-9', 'unavailable'],
    ]);
    expect(intent.missing_context[0]).toContain('https://acme.atlassian.net/browse/PAY-9');
    expect(intent.trace).toMatchObject({ call: 'intent_classifier', tokens_in: 100, tokens_out: 50, attempts: 1 });
    expect(github.fileReads.map((r) => [r.path, r.ref])).toEqual([['docs/rate-plan.md', 'a1b2c3d4']]);

    // Persisted: summary in the `intent` column (D-C); the call record has no prompt text.
    const [row] = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id));
    expect(row!.intent).toBe(CLASSIFICATION.summary);
    expect(row!.headSha).toBe('a1b2c3d4');
    const stored = JSON.stringify(row!.trace);
    expect(stored).not.toContain('Add rate limiting');
    expect(stored).not.toContain('sk_live');
    expect(stored).not.toContain('jwt');

    // Same head, no force → stored intent, no model call.
    const again = (await a.inject({ method: 'POST', url: `/pulls/${pr.id}/intent`, payload: {} })).json();
    expect(again.intent.derived_at).toBe(intent.derived_at);
    expect(structuredCalls(llm)).toHaveLength(1);
    const req = structuredCalls(llm)[0]!.req as { messages: { content: string }[] };
    expect(req.messages.map((m) => m.content).join('\n')).not.toContain('sk_live_xxx');

    // force → a new call.
    const forced = await a.inject({ method: 'POST', url: `/pulls/${pr.id}/intent`, payload: { force: true } });
    expect(forced.statusCode).toBe(200);
    expect(structuredCalls(llm)).toHaveLength(2);

    // Head moved → GET reports stale with the current head.
    await pg.handle.db.update(t.pullRequests).set({ headSha: 'ffff0000' }).where(eq(t.pullRequests.id, pr.id));
    const stale = (await a.inject({ method: 'GET', url: `/pulls/${pr.id}/intent` })).json();
    expect(stale).toMatchObject({ stale: true, current_head_sha: 'ffff0000' });
    expect(stale.intent.head_sha).toBe('a1b2c3d4');

    await a.close();
  });

  it('accepts a POST without a body', async () => {
    const { app } = makeApp();
    const a = await app;
    const pr = await makePr();
    const res = await a.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` });
    expect(res.statusCode).toBe(200);
    expect(res.json().intent.head_sha).toBe('a1b2c3d4');
    await a.close();
  });

  it('offline (no GitHub token): derives from the DB copy, description marked unavailable', async () => {
    const { app } = makeApp({ online: false });
    const a = await app;
    const pr = await makePr();
    const res = await a.inject({ method: 'POST', url: `/pulls/${pr.id}/intent`, payload: {} });
    expect(res.statusCode).toBe(200);
    const intent = res.json().intent;
    expect(intent.sources[0]).toMatchObject({ kind: 'description', status: 'unavailable', reason: 'offline' });
    expect(intent.sources.filter((s: { status: string }) => s.status === 'fetched').map((s: { kind: string }) => s.kind)).toEqual([
      'files',
    ]);
    expect(intent.confidence).toBe('low');
    await a.close();
  });

  it('repository reads and writes stay inside the workspace', async () => {
    const pr = await makePr();
    const repo = new DrizzleIntentRepository(pg.handle.db);
    const otherWs = '00000000-0000-4000-8000-000000000000';
    const intent = {
      prId: pr.id,
      headSha: 'a1b2c3d4',
      summary: 'Injected from another workspace',
      inScope: [],
      outOfScope: [],
      confidence: 'low' as const,
      sources: [],
      missingContext: [],
      provider: 'openrouter',
      model: 'm',
      trace: {
        call: 'intent_classifier' as const,
        provider: 'openrouter',
        model: 'm',
        parts: [],
        tokens_in: 0,
        tokens_out: 0,
        cost_usd: null,
        attempts: 1,
        duration_ms: 0,
        sources: [],
        confidence: 'low' as const,
      },
    };
    expect(await repo.listFiles(otherWs, pr.id)).toEqual([]);
    expect(await repo.upsert(otherWs, intent)).toBeNull();
    expect(await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id))).toEqual([]);

    expect(await repo.listFiles(workspaceId, pr.id)).toHaveLength(1);
    expect((await repo.upsert(workspaceId, intent))?.summary).toBe('Injected from another workspace');
  });

  it('404 for an unknown PR, 422 for a bad id', async () => {
    const { app } = makeApp();
    const a = await app;
    const missing = await a.inject({ method: 'GET', url: '/pulls/00000000-0000-4000-8000-000000000000/intent' });
    expect(missing.statusCode).toBe(404);
    const bad = await a.inject({ method: 'POST', url: '/pulls/not-a-uuid/intent', payload: {} });
    expect(bad.statusCode).toBeGreaterThanOrEqual(400);
    expect(bad.statusCode).toBeLessThan(500);
    await a.close();
  });

  it('502 when the model answer does not parse; nothing is stored', async () => {
    const llm = new MockLLMProvider('openai', { structured: { nope: true } });
    const a = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({}),
        github: new MockGitHubClient({ detail: { body: BODY, head_sha: 'a1b2c3d4' } }),
        llm: { openrouter: llm },
      },
    });
    const pr = await makePr();
    const res = await a.inject({ method: 'POST', url: `/pulls/${pr.id}/intent`, payload: {} });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('external_service_error');
    const rows = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id));
    expect(rows).toHaveLength(0);
    await a.close();
  });
});
