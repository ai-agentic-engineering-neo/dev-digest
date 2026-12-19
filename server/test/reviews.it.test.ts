import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import type { Review } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const describeIfDocker = hasDocker ? describe : describe.skip;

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

describeIfDocker('A2 reviews + agents (Testcontainers pg)', () => {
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
    expect(list.some((listedAgent: { id: string }) => listedAgent.id === agent.id)).toBe(true);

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

    // agent_runs row populated for A5 to aggregate
    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    expect(run!.status).toBe('done');
    expect(run!.findingsCount).toBe(1);
    expect(run!.grounding).toBe('1/2 passed');

    // cost tracking: the run's costUsd (mock LLM reports $0.001/call) lands on
    // agent_runs, the trace stats, the run history and the PR-list rollup.
    expect(run!.costUsd).toBeGreaterThan(0);
    expect(trace.stats.cost_usd).toBe(run!.costUsd);
    const history = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();
    expect(history[0].cost_usd).toBe(run!.costUsd);
    const list = (await app.inject({ method: 'GET', url: `/repos/${pr.repoId}/pulls` })).json();
    expect(list.find((listedPr: { id: string }) => listedPr.id === pr.id).cost_usd).toBe(run!.costUsd);

    await app.close();
  });

  it('PR-list cost totals every done run, re-runs included; failed/cancelled/running excluded', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const createAgent = async (name: string) => {
      const payload = { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'rev' };
      return (await app.inject({ method: 'POST', url: '/agents', payload })).json();
    };
    const firstAgent = await createAgent('Cost Agent A');
    const secondAgent = await createAgent('Cost Agent B');

    // The excluded rows carry a cost on purpose: without the route's
    // status='done' filter they would be added to the total.
    await pg.handle.db.insert(t.agentRuns).values([
      { workspaceId, prId: pr.id, agentId: firstAgent.id, status: 'done', costUsd: 0.5 },
      { workspaceId, prId: pr.id, agentId: firstAgent.id, status: 'done', costUsd: 0.002 }, // re-run
      { workspaceId, prId: pr.id, agentId: secondAgent.id, status: 'done', costUsd: 0.03 },
      { workspaceId, prId: pr.id, agentId: firstAgent.id, status: 'failed', costUsd: 9 },
      { workspaceId, prId: pr.id, agentId: firstAgent.id, status: 'cancelled', costUsd: 8 },
      { workspaceId, prId: pr.id, agentId: secondAgent.id, status: 'running', costUsd: 7 },
    ]);

    const list = (await app.inject({ method: 'GET', url: `/repos/${pr.repoId}/pulls` })).json();
    const listed = list.find((listedPr: { id: string }) => listedPr.id === pr.id);
    expect(listed.cost_usd).toBeCloseTo(0.532, 10);

    await app.close();
  });

  it.each([
    { name: 'skips done runs with an unknown cost', costs: [null, 0.01], expected: 0.01 },
    { name: 'is null when every done run has an unknown cost', costs: [null, null], expected: null },
    { name: 'keeps a genuine zero (free model)', costs: [0], expected: 0 },
  ])('PR-list cost $name', async ({ costs, expected }) => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    await pg.handle.db
      .insert(t.agentRuns)
      .values(costs.map((costUsd) => ({ workspaceId, prId: pr.id, status: 'done', costUsd })));

    const list = (await app.inject({ method: 'GET', url: `/repos/${pr.repoId}/pulls` })).json();
    const listed = list.find((listedPr: { id: string }) => listedPr.id === pr.id);
    expect(listed.cost_usd).toBe(expected);

    await app.close();
  });

  it('PR-list findings: latest review round only (newest review per agent); null when never reviewed', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    const getTimestamp = (minute: number) => new Date(Date.UTC(2026, 11, 14, 12, minute));
    const createFinding = (reviewId: string, severity: string, title: string) => ({
      reviewId,
      severity,
      title,
      category: 'bug',
      file: 'src/a.ts',
      startLine: 1,
      endLine: 2,
      rationale: 'why',
      confidence: 0.9,
    });

    const before = (await app.inject({ method: 'GET', url: `/repos/${pr.repoId}/pulls` })).json();
    expect(before.find((listedPr: { id: string }) => listedPr.id === pr.id).findings).toBeNull();

    // Agent ids are not FKs on reviews, so plain uuids stand in for two agents.
    const secAgent = '00000000-0000-4000-8000-000000000001';
    const perfAgent = '00000000-0000-4000-8000-000000000002';
    const [oldSec, newSec, perf] = await pg.handle.db
      .insert(t.reviews)
      .values([
        { workspaceId, prId: pr.id, agentId: secAgent, kind: 'review', createdAt: getTimestamp(0) },
        { workspaceId, prId: pr.id, agentId: secAgent, kind: 'review', createdAt: getTimestamp(2) },
        { workspaceId, prId: pr.id, agentId: perfAgent, kind: 'review', createdAt: getTimestamp(1) },
      ])
      .returning();
    await pg.handle.db.insert(t.findings).values([
      createFinding(oldSec!.id, 'CRITICAL', 'stale sec finding'),
      createFinding(newSec!.id, 'WARNING', 'latest sec finding'),
      createFinding(perf!.id, 'SUGGESTION', 'perf finding'),
    ]);

    const list = (await app.inject({ method: 'GET', url: `/repos/${pr.repoId}/pulls` })).json();
    const listed = list.find((listedPr: { id: string }) => listedPr.id === pr.id);

    const titles = listed.findings.map((listedFinding: { title: string }) => listedFinding.title).sort();
    expect(titles).toEqual(['latest sec finding', 'perf finding']);

    const perfFinding = listed.findings.find((listedFinding: { title: string }) => listedFinding.title === 'perf finding');
    expect(perfFinding).toMatchObject({
      severity: 'SUGGESTION',
      category: 'bug',
      file: 'src/a.ts',
      start_line: 1,
      end_line: 2,
      rationale: 'why',
      confidence: 0.9,
    });

    await app.close();
  });

  it('PR-list cost is null (not 0) when the PR has no done run', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, prId: pr.id, status: 'failed', costUsd: null });
    const list = (await app.inject({ method: 'GET', url: `/repos/${pr.repoId}/pulls` })).json();
    expect(list.find((listedPr: { id: string }) => listedPr.id === pr.id).cost_usd).toBeNull();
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
