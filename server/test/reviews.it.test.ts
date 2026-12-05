import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockLLMProvider,
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import type {
  IntentClassification,
  Review,
  RunTrace,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/**
 * A unified diff touching src/config.ts (line 11 added) so grounding can keep a
 * finding on line 11 and drop one on line 999 / a non-existent file.
 */
const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

/** A Review fixture: one valid finding (line 11), one hallucinated (line 999). */
const REVIEW_FIXTURE: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded Stripe secret introduced.',
  score: 42,
  findings: [
    {
      id: 'f-valid',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live Stripe key is committed in source.',
      suggestion: 'Move the key to an environment variable.',
      confidence: 0.95,
      kind: 'finding',
    },
    {
      id: 'f-halluc',
      severity: 'WARNING',
      category: 'bug',
      title: 'Phantom finding on a line not in the diff',
      file: 'src/config.ts',
      start_line: 999,
      end_line: 999,
      rationale: 'This line does not exist in the diff.',
      confidence: 0.5,
      kind: 'finding',
    },
  ],
};

/**
 * B2: a mock LLM that holds every structured call until `release()`, so a run
 * stays deterministically `running` while a test sends more POSTs. No network.
 */
class GatedLLMProvider extends MockLLMProvider {
  release!: () => void;
  private gate = new Promise<void>((r) => (this.release = r));
  constructor(structured: unknown) {
    super('openai', { structured });
  }
  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    await this.gate;
    return super.completeStructured(req);
  }
}

let repoSeq = 0;
async function setupRepoAndPr(db: PgFixture['handle']['db'], workspaceId: string) {
  const name = `payments-api-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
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
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
      body: 'Add rate limiting. Closes #471.',
    })
    .returning();
  // persist the patch so the reviewer can reconstruct a diff (MockGit also returns one)
  await db.insert(t.prFiles).values({
    prId: pr!.id,
    path: 'src/config.ts',
    additions: 1,
    deletions: 0,
    patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
  });
  return { repo: repo!, pr: pr! };
}

d('A2 reviews + agents (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function appWith(structured: unknown, provider: 'openai' | 'anthropic' = 'openai') {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        // No real keys: the M3 intent step must not reach OpenRouter/GitHub with a
        // developer's stored keys. Without an openrouter mock it fails and the
        // review continues without intent.
        secrets: new MockSecretsProvider({}),
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: {
          [provider]: new MockLLMProvider(provider, { structured }),
        },
      },
    });
  }

  it('agents CRUD', async () => {
    const app = await appWith(REVIEW_FIXTURE);

    const created = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: {
        name: 'Test Reviewer',
        provider: 'openai',
        model: 'gpt-4.1',
        system_prompt: 'You are a reviewer.',
      },
    });
    expect(created.statusCode).toBe(201);
    const agent = created.json();
    expect(agent.version).toBe(1);

    const list = (await app.inject({ method: 'GET', url: '/agents' })).json();
    expect(list.some((a: { id: string }) => a.id === agent.id)).toBe(true);

    // a config change bumps version
    const updated = (
      await app.inject({
        method: 'PUT',
        url: `/agents/${agent.id}`,
        payload: { system_prompt: 'Updated prompt.' },
      })
    ).json();
    expect(updated.version).toBe(2);

    await app.close();
  });

  it('runs a review: map-reduce + grounding drops the hallucinated finding, keeps the valid one', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Sec', provider: 'openai', model: 'gpt-4.1', system_prompt: 'sec' },
      })
    ).json();

    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/review`,
      payload: { agentId: agent.id },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.runs).toHaveLength(1);

    // runReview is fire-and-forget: wait for the background run, then read the
    // persisted reviews (the POST returns runIds, not the reviews themselves).
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const reviews = (
      await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })
    ).json();
    expect(reviews).toHaveLength(1);

    const review = reviews[0];
    expect(review.verdict).toBe('request_changes');
    // Score is derived from the GROUNDED findings, not the model's self-reported
    // 42: grounding keeps one CRITICAL (line 11) ⇒ 100 − 35 = 65.
    expect(review.score).toBe(65);
    // grounding kept only the valid finding (line 11), dropped the line-999 one
    expect(review.findings).toHaveLength(1);
    expect(review.findings[0].file).toBe('src/config.ts');
    expect(review.findings[0].start_line).toBe(11);

    // a run_traces document was written (single doc)
    const runId = body.runs[0].run_id;
    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(trace.config.model).toBe('gpt-4.1');
    expect(trace.stats.grounding).toBe('1/2 passed');
    expect(trace.log.length).toBeGreaterThan(0);
    // run cost (MockLLMProvider reports costUsd 0.001 per call) reaches the trace stats
    expect(trace.stats.cost_usd).toBeGreaterThan(0);

    // agent_runs row populated for A5 to aggregate
    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    expect(run!.status).toBe('done');
    expect(run!.findingsCount).toBe(1);
    expect(run!.grounding).toBe('1/2 passed');
    // …and is persisted on the row, identical to the trace value
    expect(run!.costUsd).toBeGreaterThan(0);
    expect(run!.costUsd).toBe(trace.stats.cost_usd);

    // the PR timeline exposes the same per-run cost
    const timeline = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();
    expect(timeline[0].cost_usd).toBe(run!.costUsd);

    await app.close();
  });

  it('dual-provider structured output: anthropic provider returns the same Review shape', async () => {
    const app = await appWith(REVIEW_FIXTURE, 'anthropic');
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Claude Rev', provider: 'anthropic', model: 'claude-x', system_prompt: 'rev' },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const reviews = (
      await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })
    ).json();
    expect(reviews[0].findings).toHaveLength(1);
    expect(reviews[0].model).toBe('claude-x');
    await app.close();
  });

  it('finding actions: accept, dismiss', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'ActAgent', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const reviews = (
      await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })
    ).json();
    const findingId = reviews[0].findings[0].id;

    const accepted = (
      await app.inject({ method: 'POST', url: `/findings/${findingId}/accept` })
    ).json();
    expect(accepted.finding.accepted_at).not.toBeNull();

    const dismissed = (
      await app.inject({ method: 'POST', url: `/findings/${findingId}/dismiss` })
    ).json();
    expect(dismissed.finding.dismissed_at).not.toBeNull();
    expect(dismissed.finding.accepted_at).toBeNull();

    await app.close();
  });

  it('SSE: /runs/:id/events streams events and completes', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'SseAgent', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    // The run is synchronous; events are buffered on the bus. Subscribing after
    // the run still replays the buffer (replay-first semantics), then completes.
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } })
    ).json();
    const runId = body.runs[0].run_id;

    const sse = await app.inject({ method: 'GET', url: `/runs/${runId}/events` });
    expect(sse.statusCode).toBe(200);
    expect(sse.headers['content-type']).toContain('text/event-stream');
    // The replay buffer should contain our log lines as SSE `data:` frames.
    expect(sse.payload).toContain('Starting review');
    expect(sse.payload).toContain('Citation grounding');
    await app.close();
  });

  it('M3 intent: classifier call before the review, scope filter drops out-of-scope noise, both calls logged', async () => {
    const CLASSIFICATION: IntentClassification = {
      summary: 'Adds rate limiting to the public API.',
      in_scope: ['rate limiting', 'config'],
      out_of_scope: ['logging'],
      confidence: 'high',
      missing_context: [],
    };
    const SCOPED_REVIEW: Review = {
      ...REVIEW_FIXTURE,
      findings: [
        { ...REVIEW_FIXTURE.findings[0]!, scope: 'in' },
        {
          id: 'f-out-noise',
          severity: 'WARNING',
          category: 'perf',
          title: 'Unrelated logging is chatty',
          file: 'src/config.ts',
          start_line: 11,
          end_line: 11,
          rationale: 'Out of this PR scope.',
          confidence: 0.6,
          kind: 'finding',
          scope: 'out',
        },
      ],
    };
    // One mock behind both providers, so the order of the two calls is visible.
    const llm = new MockLLMProvider('openai', {
      structuredBySchema: { IntentClassification: CLASSIFICATION, Review: SCOPED_REVIEW },
    });
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({}),
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        github: new MockGitHubClient(),
        llm: { openai: llm, openrouter: llm },
      },
    });
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Scoped', provider: 'openai', model: 'gpt-4.1', system_prompt: 'sec' },
      })
    ).json();

    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    expect(res.statusCode).toBe(200);
    const runId = res.json().runs[0].run_id;
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(run!.error ?? null).toBeNull();
    expect(run!.status).toBe('done');

    // Two separate model calls, intent first.
    const calls = llm.calls
      .filter((c) => c.method === 'completeStructured')
      .map((c) => c.req as { schemaName: string; model: string; messages: { content: string }[] });
    expect(calls.map((c) => c.schemaName)).toEqual(['IntentClassification', 'Review']);
    expect(calls[0]!.model).toBe('google/gemini-2.5-flash-lite');
    // The classifier never sees the diff body; the reviewer gets the derived intent.
    expect(calls[0]!.messages.map((m) => m.content).join('\n')).not.toContain('sk_live_xxx');
    expect(calls[1]!.messages.map((m) => m.content).join('\n')).toContain('Derived intent');

    // The out-of-scope non-bug WARNING is not persisted; the in-scope CRITICAL is, tagged.
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    const titles = reviews[0].findings.map((f: { title: string }) => f.title);
    expect(titles).toEqual(['Hardcoded Stripe secret key']);
    expect(reviews[0].findings[0].scope).toBe('in');
    const rows = await pg.handle.db.select().from(t.findings).where(eq(t.findings.reviewId, reviews[0].id));
    expect(rows.map((r) => r.scope)).toEqual(['in']);

    // Trace: intent section with the classifier call record and the filter result.
    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json() as RunTrace;
    expect(trace.intent).toMatchObject({
      head_sha: 'a1b2c3d4',
      confidence: 'high',
      stale: false,
      reused: false,
      call: { call: 'intent_classifier', provider: 'openrouter', tokens_in: 100, tokens_out: 50 },
      scope_filter: {
        applied: true,
        dropped: [{ title: 'Unrelated logging is chatty', file: 'src/config.ts', line: 11, severity: 'WARNING' }],
        collapsed: [],
      },
    });
    expect(trace.prompt_assembly.intent).toContain('Adds rate limiting to the public API.');

    // Persisted log has both call lines, with sizes and numbers but no prompt text.
    const msgs = trace.log.map((l) => l.msg);
    const classifierLine = msgs.find((m) => m.startsWith('intent_classifier call:'));
    const reviewLine = msgs.find((m) => m.startsWith('main_review call:'));
    expect(classifierLine).toContain('openrouter/google/gemini-2.5-flash-lite');
    expect(classifierLine).toContain('tokens 100 in / 50 out');
    expect(reviewLine).toContain('openai/gpt-4.1');
    expect(reviewLine).toMatch(/intent=\d+/);
    expect(msgs.indexOf(classifierLine!)).toBeLessThan(msgs.indexOf(reviewLine!));
    expect(classifierLine).not.toContain('Add rate limiting');
    expect(reviewLine).not.toContain('sk_live_xxx');

    // A second review reuses the stored intent: one more call (the review), no classifier.
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });
    const after = llm.calls.filter((c) => c.method === 'completeStructured').map((c) => (c.req as { schemaName: string }).schemaName);
    expect(after).toEqual(['IntentClassification', 'Review', 'Review']);

    await app.close();
  });

  it('M3 intent: a failing classifier never fails the review', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'NoIntent', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    const runId = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } })
    ).json().runs[0].run_id;
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(run!.status).toBe('done');
    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json() as RunTrace;
    expect(trace.intent ?? null).toBeNull();
    const unavailable = trace.log.find((l) => l.msg.startsWith('Intent unavailable'));
    expect(unavailable?.kind).toBe('info');
    expect(unavailable?.msg).toContain('OPENROUTER_API_KEY is not configured');
    expect(trace.log.some((l) => l.kind === 'error')).toBe(false);
    await app.close();
  });

  // B1 (M4): `?latest=per-agent` applies Rule L on reviews, server-side.
  async function insertAgent(db: PgFixture['handle']['db'], name: string) {
    const [agent] = await db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 's' })
      .returning();
    return agent!;
  }
  async function insertReview(
    db: PgFixture['handle']['db'],
    prId: string,
    opts: { agentId: string | null; createdAt: Date; kind?: 'summary' | 'review'; findings?: number },
  ) {
    const [review] = await db
      .insert(t.reviews)
      .values({
        workspaceId,
        prId,
        agentId: opts.agentId,
        kind: opts.kind ?? 'review',
        verdict: 'comment',
        summary: 's',
        score: 90,
        model: 'gpt-4.1',
        createdAt: opts.createdAt,
      })
      .returning();
    for (let i = 0; i < (opts.findings ?? 0); i++) {
      await db.insert(t.findings).values({
        reviewId: review!.id,
        file: 'src/config.ts',
        startLine: 11,
        endLine: 11,
        severity: 'WARNING',
        category: 'bug',
        title: `finding ${i}`,
        rationale: 'r',
        confidence: 0.9,
      });
    }
    return review!;
  }

  it('B1: ?latest=per-agent returns each agent\'s newest review, even one with zero findings', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const db = pg.handle.db;
    const { pr } = await setupRepoAndPr(db, workspaceId);
    const a = await insertAgent(db, 'B1 Agent A');
    const b = await insertAgent(db, 'B1 Agent B');
    const aOld = await insertReview(db, pr.id, {
      agentId: a.id,
      createdAt: new Date('2026-12-01T10:00:00Z'),
      findings: 2,
    });
    // A's newest run found nothing: it must still win over A's older review.
    const aNew = await insertReview(db, pr.id, {
      agentId: a.id,
      createdAt: new Date('2026-12-01T12:00:00Z'),
      findings: 0,
    });
    const bOnly = await insertReview(db, pr.id, {
      agentId: b.id,
      createdAt: new Date('2026-12-01T11:00:00Z'),
      findings: 1,
    });
    // A summary row never counts as an agent's latest review.
    const summary = await insertReview(db, pr.id, {
      agentId: null,
      kind: 'summary',
      createdAt: new Date('2026-12-01T13:00:00Z'),
    });

    const latest = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews?latest=per-agent` });
    expect(latest.statusCode).toBe(200);
    const latestBody = latest.json() as { id: string; agent_name: string | null; findings: unknown[] }[];
    expect(latestBody.map((r) => r.id)).toEqual([aNew.id, bOnly.id]);
    expect(latestBody[0]!.findings).toHaveLength(0);
    expect(latestBody[0]!.agent_name).toBe('B1 Agent A');
    expect(latestBody.some((r) => r.id === aOld.id)).toBe(false);

    // No parameter: every review, as before (newest first).
    const all = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` });
    expect(all.statusCode).toBe(200);
    expect((all.json() as { id: string }[]).map((r) => r.id)).toEqual([
      summary.id,
      aNew.id,
      bOnly.id,
      aOld.id,
    ]);

    const bogus = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews?latest=bogus` });
    expect(bogus.statusCode).toBe(422);

    await app.close();
  });

  // B2 (M4): a request for an agent already running on the PR attaches to that run.
  function gatedApp(llm: GatedLLMProvider) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({}),
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: llm },
      },
    });
  }
  type RunRes = { pr_id: string; runs: { run_id: string; agent_id: string; attached: boolean }[] };

  it('B2: a second POST while the agent is running attaches; after it ends a new run starts', async () => {
    const llm = new GatedLLMProvider(REVIEW_FIXTURE);
    const app = await gatedApp(llm);
    const db = pg.handle.db;
    const { pr } = await setupRepoAndPr(db, workspaceId);
    const agent = await insertAgent(db, 'B2 Agent');
    const post = () =>
      app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });

    const first = await post();
    expect(first.statusCode).toBe(200);
    const firstRun = (first.json() as RunRes).runs[0]!;
    expect(firstRun.attached).toBe(false);

    const second = await post();
    expect(second.statusCode).toBe(200);
    expect((second.json() as RunRes).runs).toEqual([
      { run_id: firstRun.run_id, agent_id: agent.id, agent_name: 'B2 Agent', attached: true },
    ]);
    const timeline = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json() as {
      run_id: string;
      agent_id: string | null;
      status: string;
    }[];
    const forAgent = timeline.filter((r) => r.agent_id === agent.id);
    expect(forAgent).toHaveLength(1);
    expect(forAgent[0]).toMatchObject({ run_id: firstRun.run_id, status: 'running' });

    // Finish the in-flight run; the next POST starts a fresh one.
    llm.release();
    const [done] = await waitForPrRuns(db, pr.id, { expected: 1 });
    expect(done!.status).toBe('done');
    const third = await post();
    expect(third.statusCode).toBe(200);
    const thirdRun = (third.json() as RunRes).runs[0]!;
    expect(thirdRun.attached).toBe(false);
    expect(thirdRun.run_id).not.toBe(firstRun.run_id);
    await waitForPrRuns(db, pr.id, { expected: 2 });
    const after = await db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
    expect(after).toHaveLength(2);

    // A bodyless POST reaches the handler (nullish body) and fails on the missing target.
    const bodyless = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review` });
    expect(bodyless.statusCode).toBe(400);

    await app.close();
  });

  it('B2: two concurrent POSTs for the same agent create exactly one run', async () => {
    const llm = new GatedLLMProvider(REVIEW_FIXTURE);
    const app = await gatedApp(llm);
    const db = pg.handle.db;
    const { pr } = await setupRepoAndPr(db, workspaceId);
    const agent = await insertAgent(db, 'B2 Concurrent Agent');
    const post = () =>
      app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });

    const [a, b] = await Promise.all([post(), post()]);
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    const runA = (a.json() as RunRes).runs[0]!;
    const runB = (b.json() as RunRes).runs[0]!;
    expect(runA.run_id).toBe(runB.run_id);
    expect([runA.attached, runB.attached].sort()).toEqual([false, true]);
    const rows = await db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
    expect(rows).toHaveLength(1);

    llm.release();
    await waitForPrRuns(db, pr.id, { expected: 1 });
    // Only the started run executed: one persisted review, not two.
    expect((await db.select().from(t.reviews).where(eq(t.reviews.prId, pr.id))).length).toBe(1);
    await app.close();
  });

  it('run all enabled agents reviews with each enabled agent', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { all: true } })
    ).json();
    // seed has 2 enabled agents; we may have created more above in this PR's ws.
    expect(body.runs.length).toBeGreaterThanOrEqual(2);
    await app.close();
  });
});
