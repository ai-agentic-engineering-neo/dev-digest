/**
 * Intent routes over a real Postgres: response schema, workspace scope, staleness,
 * rate limits, the review run trace, and the Drizzle repository / read model.
 * GitHub, the models and the secrets are always doubles; global `fetch` is
 * stubbed to fail, so nothing here can reach the network.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { PrIntentRecord, RunTrace, StructuredRequest } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
  type MockGitHubOptions,
  type MockLLMOptions,
} from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { DrizzleIntentRepository } from '../src/modules/intent/infrastructure/drizzle-intent.repository.js';
import { DrizzlePullEvidenceReader } from '../src/modules/intent/infrastructure/drizzle-pull-evidence.reader.js';
import type { PrIntent } from '../src/modules/intent/domain/intent.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[intent] Docker not available — skipping integration tests.');
}

const config = (): AppConfig =>
  loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    REPO_INTEL_ENABLED: 'false',
  } as NodeJS.ProcessEnv);

const GHOST = '00000000-0000-0000-0000-000000000000';
const HEAD = 'a1b2c3d4';
const DEFAULT_MODEL = 'deepseek/deepseek-v4-flash';

const SUBSTANTIVE =
  'This change adds a token bucket rate limiter to every public endpoint so that one noisy ' +
  'client can no longer exhaust the shared database connection pool during traffic spikes.';

const LINKED_BODY = `${SUBSTANTIVE} Closes #3. The plan is in specs/rate-limit.md.`;
const PLAN_TEXT = '# Rate limit plan\nPLAN-TEXT-MARKER: limit every public route.';
const ISSUE_TEXT = 'ISSUE-TEXT-MARKER: the pool is exhausted by one client.';

const ANSWER = {
  intent: 'Rate limit the public API',
  in_scope: ['Token bucket on public routes'],
  out_of_scope: ['Admin routes'],
  conflicts: ['The issue names a lower limit.'],
};

const REVIEW = { verdict: 'approve', summary: 'ok', score: 90, findings: [] };

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  limit: 100,
   redisUrl: x,`;

d('intent (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let foreignWorkspaceId: string;
  let sequence = 0;
  const apps: FastifyInstance[] = [];
  let network: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    workspaceId = ws!.id;
    foreignWorkspaceId = other!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });
  beforeEach(() => {
    network = vi.fn(async () => {
      throw new Error('network is off in this suite');
    });
    vi.stubGlobal('fetch', network);
  });
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
    vi.unstubAllGlobals();
    // Links are only parsed into coordinates: no author URL is ever requested.
    expect(network).not.toHaveBeenCalled();
  });

  /** A new repository with one PR; `body` defaults to a description linking an issue and a plan. */
  async function addPull(
    over: Partial<typeof t.pullRequests.$inferInsert> = {},
    ws: string = workspaceId,
  ) {
    const n = sequence++;
    const name = `intent-${n}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws,
        repoId: repo!.id,
        number: 482,
        title: 'Add rate limiting',
        author: 'marisa.koch',
        branch: 'feat/rl',
        base: 'main',
        headSha: HEAD,
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
        body: LINKED_BODY,
        ...over,
      })
      .returning();
    await pg.handle.db.insert(t.prCommits).values({
      prId: pr!.id,
      sha: HEAD,
      message: 'Add limiter',
      author: 'marisa.koch',
    });
    await pg.handle.db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/config.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  limit: 100,\n   redisUrl: x,',
    });
    return { repo: repo!, pr: pr!, name: `acme/${name}` };
  }

  /** What GitHub holds for the links of `LINKED_BODY`. */
  const linked = (name: string): MockGitHubOptions => ({
    issues: {
      [`${name}#3`]: { number: 3, title: 'Pool exhaustion', body: ISSUE_TEXT, state: 'open' },
    },
    files: { [`${name}:specs/rate-limit.md`]: PLAN_TEXT },
  });

  async function setup(
    opts: {
      github?: MockGitHubOptions;
      /** false: no override, so the key must come from the (empty) secrets. */
      intentModel?: boolean;
      config?: AppConfig;
    } = {},
  ) {
    const github = new MockGitHubClient(opts.github ?? {});
    const intentOptions: MockLLMOptions = { structured: ANSWER };
    const intentLlm = new MockLLMProvider('openai', intentOptions);
    const reviewLlm = new MockLLMProvider('openai', { structured: REVIEW });
    const app = await buildApp({
      config: opts.config ?? config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github,
        git: new MockGitClient({ diff: DIFF }),
        embedder: new MockEmbedder(),
        llm: {
          openai: reviewLlm,
          ...(opts.intentModel === false ? {} : { openrouter: intentLlm }),
        },
      },
    });
    apps.push(app);
    const modelCalls = () =>
      intentLlm.calls
        .filter((c) => c.method === 'completeStructured')
        .map((c) => c.req as StructuredRequest<unknown>);
    return { app, github, intentOptions, modelCalls, reviewLlm };
  }

  const get = (app: FastifyInstance, prId: string) =>
    app.inject({ method: 'GET', url: `/pulls/${prId}/intent` });
  const compute = (app: FastifyInstance, prId: string) =>
    app.inject({ method: 'POST', url: `/pulls/${prId}/intent` });
  const recompute = (app: FastifyInstance, prId: string) =>
    app.inject({ method: 'POST', url: `/pulls/${prId}/intent/recompute` });
  const rows = (prId: string) =>
    pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
  const change = (prId: string, values: Partial<typeof t.pullRequests.$inferInsert>) =>
    pg.handle.db.update(t.pullRequests).set(values).where(eq(t.pullRequests.id, prId));

  describe('routes', () => {
    it('GET answers null before the first computation, calling neither GitHub nor the model', async () => {
      const { app, github, modelCalls } = await setup();
      const { pr } = await addPull();

      const res = await get(app, pr.id);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ intent: null });
      expect(modelCalls()).toHaveLength(0);
      expect(github.reads).toEqual([]);
      expect(await rows(pr.id)).toEqual([]);
    });

    it('POST computes, returns every record field and stores it with tokens and cost', async () => {
      const { pr, name } = await addPull();
      const { app, github, modelCalls } = await setup({ github: linked(name) });

      const res = await compute(app, pr.id);

      expect(res.statusCode).toBe(200);
      const record = res.json().intent as PrIntentRecord;
      expect(record).toEqual({
        pr_id: pr.id,
        intent: ANSWER.intent,
        in_scope: ANSWER.in_scope,
        out_of_scope: ANSWER.out_of_scope,
        conflicts: ANSWER.conflicts,
        confidence: 'high',
        sources: expect.any(Array),
        head_sha: HEAD,
        provider: 'openrouter',
        model: DEFAULT_MODEL,
        tokens_in: 100,
        tokens_out: 50,
        cost_usd: 0.001,
        computed_at: expect.any(String),
        stale: false,
      });
      expect(new Date(record.computed_at).toISOString()).toBe(record.computed_at);
      const source = (kind: string, ref: string | null, status = 'used') => ({
        kind,
        ref,
        status,
        truncated: false,
      });
      expect(record.sources).toHaveLength(7);
      expect(record.sources).toEqual(
        expect.arrayContaining([
          source('doc', `specs/rate-limit.md@${HEAD}`),
          source('issue', '#3'),
          source('description', null),
          source('title', null),
          source('branch', null),
          source('commits', null),
          source('paths', null),
        ]),
      );

      // One call of the default `review_intent` model; the plan comes first.
      expect(modelCalls()).toHaveLength(1);
      expect(modelCalls()[0]!.model).toBe(DEFAULT_MODEL);
      const input = modelCalls()[0]!.messages[1]!.content;
      expect(input.indexOf('PLAN-TEXT-MARKER')).toBeGreaterThan(-1);
      expect(input.indexOf('PLAN-TEXT-MARKER')).toBeLessThan(input.indexOf('ISSUE-TEXT-MARKER'));
      expect(input.indexOf('ISSUE-TEXT-MARKER')).toBeLessThan(
        input.indexOf('<untrusted source="description">'),
      );
      expect(github.reads).toHaveLength(2);
      expect(github.reads).toEqual(
        expect.arrayContaining([
          { method: 'getIssue', repo: name, number: 3 },
          { method: 'getFileAtRef', repo: name, path: 'specs/rate-limit.md', ref: HEAD },
        ]),
      );

      const [row] = await rows(pr.id);
      expect(row).toMatchObject({
        workspaceId,
        intent: ANSWER.intent,
        inScope: ANSWER.in_scope,
        outOfScope: ANSWER.out_of_scope,
        conflicts: ANSWER.conflicts,
        confidence: 'high',
        sources: record.sources,
        headSha: HEAD,
        provider: 'openrouter',
        model: DEFAULT_MODEL,
        tokensIn: 100,
        tokensOut: 50,
        costUsd: 0.001,
      });
      // The intent call is not an agent run.
      expect(
        await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id)),
      ).toEqual([]);

      // The response schema of GET drops nothing.
      const read = await get(app, pr.id);
      expect(read.statusCode).toBe(200);
      expect(read.json()).toEqual({ intent: record });
    });

    it('lists links outside the owner as external not_fetched, never reads them, lowers confidence', async () => {
      const jira = 'https://jira.example.com/browse/AB-1';
      const foreign = 'https://github.com/someone-else/api/blob/main/plan.md';
      const { pr, name } = await addPull({ body: `${LINKED_BODY} ${jira} ${foreign}` });
      const { app, github } = await setup({ github: linked(name) });

      const res = await compute(app, pr.id);

      expect(res.statusCode).toBe(200);
      const record = res.json().intent as PrIntentRecord;
      for (const ref of [jira, foreign]) {
        expect(record.sources).toContainEqual({
          kind: 'external',
          ref,
          status: 'not_fetched',
          truncated: false,
        });
      }
      // AC-3: substantive description + doc + issue is `high`, one step down for an unloaded link.
      expect(record.confidence).toBe('medium');
      expect(github.reads.every((r) => r.repo === name)).toBe(true);
    });

    it('keeps a stored intent on POST, marks it stale after a change and clears it on recompute', async () => {
      const { pr, name } = await addPull();
      const { app, github, intentOptions, modelCalls } = await setup({ github: linked(name) });

      const first = (await compute(app, pr.id)).json().intent as PrIntentRecord;
      const reads = github.reads.length;

      const again = await compute(app, pr.id);
      expect(again.statusCode).toBe(200);
      expect(again.json()).toEqual({ intent: first });
      expect((await get(app, pr.id)).json().intent.stale).toBe(false);
      expect(modelCalls()).toHaveLength(1);
      expect(github.reads).toHaveLength(reads);

      await change(pr.id, { title: 'Add rate limiting v2' });

      expect((await get(app, pr.id)).json()).toEqual({ intent: { ...first, stale: true } });
      const onView = await compute(app, pr.id);
      expect(onView.statusCode).toBe(200);
      expect(onView.json()).toEqual({ intent: { ...first, stale: true } });
      expect(modelCalls()).toHaveLength(1);
      expect(github.reads).toHaveLength(reads);

      intentOptions.structured = { ...ANSWER, intent: 'A fresh intent' };
      const forced = await recompute(app, pr.id);

      expect(forced.statusCode).toBe(200);
      expect(forced.json().intent).toMatchObject({ intent: 'A fresh intent', stale: false });
      expect(modelCalls()).toHaveLength(2);
      expect((await get(app, pr.id)).json()).toEqual({ intent: forced.json().intent });
      expect(await rows(pr.id)).toHaveLength(1);
    });

    it('recompute calls the model even when nothing changed', async () => {
      const { pr, name } = await addPull();
      const { app, modelCalls } = await setup({ github: linked(name) });
      await compute(app, pr.id);

      expect((await recompute(app, pr.id)).statusCode).toBe(200);

      expect(modelCalls()).toHaveLength(2);
    });

    it.each([
      ['head SHA', { headSha: 'ffff0000' }],
      ['title', { title: 'Another title' }],
      ['body', { body: 'Another body' }],
      ['branch', { branch: 'feat/other' }],
    ])('GET is stale after the stored %s changes', async (_what, values) => {
      const { pr, name } = await addPull();
      const { app, modelCalls } = await setup({ github: linked(name) });
      await compute(app, pr.id);
      expect((await get(app, pr.id)).json().intent.stale).toBe(false);

      await change(pr.id, values);

      expect((await get(app, pr.id)).json().intent.stale).toBe(true);
      expect(modelCalls()).toHaveLength(1);
    });

    it.each([
      ['nothing', {}, false],
      ['head SHA', { head_sha: 'ffff0000' }, true],
      ['title', { title: 'Renamed on GitHub' }, true],
      ['branch', { branch: 'feat/renamed' }, true],
    ])(
      'GET /pulls/:id stores what GitHub reports: a new %s sets stale accordingly',
      async (_what, news, stale) => {
        const { pr, name } = await addPull();
        const { app, modelCalls } = await setup({
          github: {
            ...linked(name),
            detail: {
              title: pr.title,
              branch: pr.branch,
              head_sha: pr.headSha,
              body: pr.body,
              commits: [
                { sha: HEAD, message: 'Add limiter', author: 'marisa.koch', committed_at: null },
              ],
              ...news,
            },
          },
        });
        await compute(app, pr.id);

        const detail = await app.inject({ method: 'GET', url: `/pulls/${pr.id}` });

        expect(detail.statusCode).toBe(200);
        const [stored] = await pg.handle.db
          .select()
          .from(t.pullRequests)
          .where(eq(t.pullRequests.id, pr.id));
        const expected = { title: pr.title, branch: pr.branch, head_sha: pr.headSha, ...news };
        expect(stored).toMatchObject({
          title: expected.title,
          branch: expected.branch,
          headSha: expected.head_sha,
        });
        expect((await get(app, pr.id)).json().intent.stale).toBe(stale);
        expect(modelCalls()).toHaveLength(1);
      },
    );

    it('answers 404 on all three routes for a PR of another workspace and for an unknown id', async () => {
      const foreign = await addPull({}, foreignWorkspaceId);
      const repository = new DrizzleIntentRepository(pg.handle.db);
      await repository.upsert(foreignWorkspaceId, foreign.pr.id, storedIntent(foreign.pr.id));
      const before = await rows(foreign.pr.id);
      const { app, github, modelCalls } = await setup({ github: linked(foreign.name) });

      for (const prId of [foreign.pr.id, GHOST]) {
        for (const call of [get, compute, recompute]) {
          const res = await call(app, prId);
          expect(res.statusCode).toBe(404);
          expect(res.json().error.code).toBe('not_found');
          expect(res.payload).not.toContain('Stored intent');
        }
      }
      expect(modelCalls()).toHaveLength(0);
      expect(github.reads).toEqual([]);
      expect(await rows(foreign.pr.id)).toEqual(before);
    });

    it('rejects an id that is not a uuid', async () => {
      const { app } = await setup();
      for (const call of [get, compute, recompute]) {
        expect((await call(app, 'nope')).statusCode).toBe(422);
      }
    });

    it('answers 500 config_error without a model key and stores nothing', async () => {
      const { pr, name } = await addPull();
      const { app } = await setup({ github: linked(name), intentModel: false });

      for (const call of [compute, recompute]) {
        const res = await call(app, pr.id);
        expect(res.statusCode).toBe(500);
        expect(res.json().error.code).toBe('config_error');
      }
      expect(await rows(pr.id)).toEqual([]);
    });

    it('answers 502 on an answer outside the schema; a failed recompute keeps the old intent', async () => {
      const { pr, name } = await addPull();
      const { app, intentOptions } = await setup({ github: linked(name) });

      intentOptions.structured = { nope: true };
      const failed = await compute(app, pr.id);
      expect(failed.statusCode).toBe(502);
      expect(failed.json().error.code).toBe('intent_extraction_failed');
      expect(await rows(pr.id)).toEqual([]);

      intentOptions.structured = ANSWER;
      const stored = (await compute(app, pr.id)).json().intent;
      intentOptions.structured = { nope: true };
      expect((await recompute(app, pr.id)).statusCode).toBe(502);

      expect((await get(app, pr.id)).json()).toEqual({ intent: stored });
    });

    it('uses the review_intent model chosen in Settings, without marking the intent stale', async () => {
      const { pr, name } = await addPull();
      const { app, modelCalls } = await setup({ github: linked(name) });
      await compute(app, pr.id);
      try {
        const put = await app.inject({
          method: 'PUT',
          url: '/settings',
          payload: {
            feature_models: {
              review_intent: { provider: 'openrouter', model: 'z-ai/glm-4.7-flash' },
            },
          },
        });
        expect(put.statusCode).toBe(200);
        expect((await get(app, pr.id)).json().intent).toMatchObject({
          model: DEFAULT_MODEL,
          stale: false,
        });

        const forced = await recompute(app, pr.id);

        expect(forced.json().intent.model).toBe('z-ai/glm-4.7-flash');
        expect(modelCalls().map((c) => c.model)).toEqual([DEFAULT_MODEL, 'z-ai/glm-4.7-flash']);
      } finally {
        await pg.handle.db.delete(t.settings).where(eq(t.settings.key, 'feature_models'));
      }
    });
  });

  describe('rate limits', () => {
    // The limiter is off under NODE_ENV=test.
    const limited = () => ({ ...config(), nodeEnv: 'production' as const });

    it('allows 5 recomputes a minute and answers 429 to the 6th, without a model call', async () => {
      const { pr, name } = await addPull();
      const { app, modelCalls } = await setup({ github: linked(name), config: limited() });

      for (let i = 0; i < 5; i += 1) {
        expect((await recompute(app, pr.id)).statusCode).toBe(200);
      }
      const sixth = await recompute(app, pr.id);

      expect(sixth.statusCode).toBe(429);
      expect(sixth.json().error.code).toBe('rate_limited');
      expect(modelCalls()).toHaveLength(5);
      // Reading is not limited by the recompute bucket.
      expect((await get(app, pr.id)).statusCode).toBe(200);
    });

    it('allows 60 POSTs of the intent a minute and answers 429 to the 61st', async () => {
      const { pr, name } = await addPull();
      const { app, modelCalls } = await setup({ github: linked(name), config: limited() });

      const statuses: number[] = [];
      for (let i = 0; i < 61; i += 1) statuses.push((await compute(app, pr.id)).statusCode);

      expect(statuses).toEqual([...Array<number>(60).fill(200), 429]);
      expect(modelCalls()).toHaveLength(1);
    });
  });

  describe('review run', () => {
    async function review(app: FastifyInstance, prId: string, expected: number) {
      const agent = (
        await app.inject({
          method: 'POST',
          url: '/agents',
          payload: {
            name: `Intent reviewer ${sequence++}`,
            provider: 'openai',
            model: 'gpt-4.1',
            system_prompt: 'Review.',
          },
        })
      ).json();
      const res = await app.inject({
        method: 'POST',
        url: `/pulls/${prId}/review`,
        payload: { agentId: agent.id },
      });
      expect(res.statusCode).toBe(200);
      const runId = res.json().runs[0].run_id as string;
      await waitForPrRuns(pg.handle.db, prId, { expected });
      const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
      // The run turns terminal before its trace is written: wait for the trace itself.
      const saved = await vi.waitFor(
        async () => {
          const [row] = await pg.handle.db
            .select()
            .from(t.runTraces)
            .where(eq(t.runTraces.runId, runId));
          expect(row).toBeDefined();
          return row!;
        },
        { timeout: 5_000, interval: 25 },
      );
      const served = await app.inject({ method: 'GET', url: `/runs/${runId}/trace` });
      return { run: run!, trace: saved.trace as RunTrace, served: served.json() as RunTrace };
    }

    it('stores the intent slot in run_traces, logs its cost and reuses it next time', async () => {
      const { pr, name } = await addPull();
      const { app, modelCalls, reviewLlm } = await setup({ github: linked(name) });

      const first = await review(app, pr.id, 1);

      expect(first.run.status).toBe('done');
      const slot = first.trace.prompt_assembly.intent!;
      expect(slot).toContain(`Intent: ${ANSWER.intent}`);
      expect(slot).toContain('Confidence: high');
      expect(first.served.prompt_assembly.intent).toBe(slot);
      const prompt = (reviewLlm.calls[0]!.req as StructuredRequest<unknown>).messages[1]!.content;
      expect(prompt).toContain(`<untrusted source="derived-intent">\n${slot}\n</untrusted>`);
      // Agents get the intent only, never the plan.
      expect(prompt).not.toContain('PLAN-TEXT-MARKER');
      expect(first.trace.log.map((l) => l.msg)).toEqual(
        expect.arrayContaining([
          'Deriving PR intent…',
          `Intent computed via openrouter/${DEFAULT_MODEL} · 100→50 tok · $0.0010`,
        ]),
      );
      // The run keeps its own usage: the intent's tokens and cost are not added.
      expect(first.run).toMatchObject({ tokensIn: 100, tokensOut: 50, costUsd: 0.001 });
      expect(await rows(pr.id)).toHaveLength(1);

      const second = await review(app, pr.id, 2);

      expect(second.trace.prompt_assembly.intent).toBe(slot);
      expect(second.trace.log.some((l) => l.msg.startsWith('Intent reused (high; sources: '))).toBe(
        true,
      );
      expect(modelCalls()).toHaveLength(1);
    });

    it.each([
      [
        'without a model key',
        { intentModel: false },
        undefined,
        'Intent skipped: OPENROUTER_API_KEY is not configured',
      ],
      [
        'on an answer outside the schema',
        {},
        { nope: true },
        'Intent skipped: Could not derive the PR intent. Try again.',
      ],
    ])('finishes the run %s, with an info line only', async (_case, opts, answer, line) => {
      const { pr, name } = await addPull();
      const { app, intentOptions } = await setup({ github: linked(name), ...opts });
      if (answer) intentOptions.structured = answer;

      const out = await review(app, pr.id, 1);

      expect(out.run.status).toBe('done');
      expect(out.trace.log.find((l) => l.msg === line)?.kind).toBe('info');
      expect(out.trace.log.filter((l) => l.kind === 'error')).toEqual([]);
      expect(out.trace.prompt_assembly.intent).toBeNull();
      expect(await rows(pr.id)).toEqual([]);
    });
  });

  function storedIntent(prId: string, over: Partial<PrIntent> = {}): PrIntent {
    return {
      prId,
      intent: 'Stored intent',
      inScope: ['in'],
      outOfScope: ['out'],
      conflicts: ['conflict'],
      confidence: 'medium',
      sources: [{ kind: 'issue', ref: '#3', status: 'used', truncated: true }],
      headSha: HEAD,
      prHash: 'pr-hash',
      baseHash: 'base-hash',
      inputHash: 'input-hash',
      provider: 'openrouter',
      model: DEFAULT_MODEL,
      tokensIn: 11,
      tokensOut: 7,
      costUsd: null,
      computedAt: new Date('2026-11-29T10:00:00.000Z'),
      ...over,
    };
  }

  describe('DrizzleIntentRepository', () => {
    it('round-trips every field and replaces the row of its own workspace', async () => {
      const { pr } = await addPull();
      const repository = new DrizzleIntentRepository(pg.handle.db);
      expect(await repository.get(workspaceId, pr.id)).toBeNull();

      await repository.upsert(workspaceId, pr.id, storedIntent(pr.id));
      expect(await repository.get(workspaceId, pr.id)).toEqual(storedIntent(pr.id));

      const next = storedIntent(pr.id, { intent: 'Next', costUsd: 0.5, tokensIn: 99 });
      await repository.upsert(workspaceId, pr.id, next);
      expect(await repository.get(workspaceId, pr.id)).toEqual(next);
      expect(await rows(pr.id)).toHaveLength(1);
    });

    it('neither reads nor overwrites the row of another workspace', async () => {
      const { pr } = await addPull();
      const repository = new DrizzleIntentRepository(pg.handle.db);
      await repository.upsert(workspaceId, pr.id, storedIntent(pr.id));

      expect(await repository.get(foreignWorkspaceId, pr.id)).toBeNull();
      await repository.upsert(
        foreignWorkspaceId,
        pr.id,
        storedIntent(pr.id, { intent: 'Overwritten' }),
      );

      expect(await repository.get(foreignWorkspaceId, pr.id)).toBeNull();
      expect(await repository.get(workspaceId, pr.id)).toEqual(storedIntent(pr.id));
      expect((await rows(pr.id))[0]!.workspaceId).toBe(workspaceId);
    });
  });

  describe('DrizzlePullEvidenceReader', () => {
    it('loads the PR with its own commits (oldest first) and files, inside its workspace only', async () => {
      const { pr, name } = await addPull();
      await addPull(); // another PR whose rows must not leak in
      const { db } = pg.handle;
      await db.delete(t.prCommits).where(eq(t.prCommits.prId, pr.id));
      await db.insert(t.prCommits).values([
        { prId: pr.id, sha: 'b', message: 'second', author: 'a', committedAt: new Date(2000) },
        { prId: pr.id, sha: 'c', message: 'first', author: 'a', committedAt: new Date(1000) },
      ]);
      await db
        .insert(t.prFiles)
        .values({ prId: pr.id, path: 'a.ts', additions: 2, deletions: 3, patch: null });
      const reader = new DrizzlePullEvidenceReader(db);

      expect(await reader.load(workspaceId, pr.id)).toEqual({
        prId: pr.id,
        repo: { owner: 'acme', name: name.split('/')[1] },
        number: 482,
        title: 'Add rate limiting',
        body: LINKED_BODY,
        branch: 'feat/rl',
        headSha: HEAD,
        commits: ['first', 'second'],
        files: [
          { path: 'a.ts', additions: 2, deletions: 3, patch: null },
          {
            path: 'src/config.ts',
            additions: 1,
            deletions: 0,
            patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  limit: 100,\n   redisUrl: x,',
          },
        ],
      });
      expect(await reader.load(foreignWorkspaceId, pr.id)).toBeNull();
      expect(await reader.load(workspaceId, GHOST)).toBeNull();
    });
  });
});
