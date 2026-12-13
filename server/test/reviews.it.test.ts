import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import type { Review } from '@devdigest/shared';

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

  function appWith(
    structured: unknown,
    provider: 'openai' | 'anthropic' = 'openai',
    extra: { github?: MockGitHubClient } = {},
  ) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        ...extra,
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

  it('review trigger tolerates an empty body: it reaches the use case (400), not the validator (422)', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);

    // No payload at all, and an empty object: neither names an agent.
    for (const payload of [undefined, {}]) {
      const res = await app.inject({
        method: 'POST',
        url: `/pulls/${pr.id}/review`,
        ...(payload ? { payload } : {}),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('invalid_run_request');
    }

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

    await app.close();
  });

  it('M1 run cost: a done run persists usage cost and every read route returns it', async () => {
    // GitHub mocked with no remote PRs so the list route serves persisted rows only.
    const app = await appWith(REVIEW_FIXTURE, 'openai', { github: new MockGitHubClient({ pulls: [] }) });
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'CostAgent', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } })
    ).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const runId = body.runs[0].run_id;

    // MockLLMProvider reports costUsd 0.001 per call; the run sums its calls.
    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    expect(run!.status).toBe('done');
    expect(run!.costUsd).toBeGreaterThan(0);
    const cost = run!.costUsd;

    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(trace.stats.cost_usd).toBe(cost);

    const runs = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();
    expect(runs[0].cost_usd).toBe(cost);

    const pulls = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls` })).json();
    expect(pulls.find((p: { id: string }) => p.id === pr.id).total_cost_usd).toBe(cost);

    await app.close();
  });

  it('M1 run cost: the PR list totals the cost of every run on the PR, not just the latest', async () => {
    const app = await appWith(REVIEW_FIXTURE, 'openai', { github: new MockGitHubClient({ pulls: [] }) });
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'TotalCostAgent', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    // Two separate reviews of the same PR → two done runs, each with its own cost.
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    const runs = await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });

    const costs = runs.map((r) => r.costUsd ?? 0);
    expect(costs).toHaveLength(2);
    expect(Math.min(...costs)).toBeGreaterThan(0);

    const pulls = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls` })).json();
    expect(pulls.find((p: { id: string }) => p.id === pr.id).total_cost_usd).toBeCloseTo(costs[0]! + costs[1]!, 10);

    await app.close();
  });

  it('M1 run cost: a failed run stores no cost and the PR list shows none', async () => {
    // `{}` fails the Review schema inside MockLLMProvider → the run fails.
    const app = await appWith({}, 'openai', { github: new MockGitHubClient({ pulls: [] }) });
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'FailAgent', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    const body = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } })
    ).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    const [run] = await pg.handle.db
      .select()
      .from(t.agentRuns)
      .where(eq(t.agentRuns.id, body.runs[0].run_id));
    expect(run!.status).toBe('failed');
    expect(run!.costUsd).toBeNull();

    const pulls = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls` })).json();
    expect(pulls.find((p: { id: string }) => p.id === pr.id).total_cost_usd).toBeNull();

    await app.close();
  });

  it("M1 findings column: the PR list sums each agent's latest review and skips superseded ones", async () => {
    const app = await appWith(REVIEW_FIXTURE, 'openai', { github: new MockGitHubClient({ pulls: [] }) });
    const { repo, pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    // A second PR in the same repo that nobody reviewed.
    const [unreviewed] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo.id,
        number: 483,
        title: 'Unreviewed',
        author: 'marisa.koch',
        branch: 'feat/x',
        base: 'main',
        headSha: 'ffff0000',
        status: 'needs_review',
      })
      .returning();
    const agents = await pg.handle.db.select().from(t.agents);
    const [security, performance] = [agents[0]!.id, agents[1]!.id];

    // Reviews are written directly, with explicit timestamps, so "latest per
    // agent" does not depend on run timing.
    const review = async (agentId: string, createdAt: string, severities: string[]) => {
      const [rv] = await pg.handle.db
        .insert(t.reviews)
        .values({ workspaceId, prId: pr.id, agentId, kind: 'review', score: 50, createdAt: new Date(createdAt) })
        .returning();
      if (severities.length === 0) return;
      await pg.handle.db.insert(t.findings).values(
        severities.map((severity) => ({
          reviewId: rv!.id,
          file: 'src/config.ts',
          startLine: 11,
          endLine: 11,
          severity,
          category: 'security',
          title: `${severity} finding`,
          rationale: 'r',
          confidence: 0.9,
        })),
      );
    };
    await review(security, '2026-01-01T10:00:00Z', ['CRITICAL', 'CRITICAL', 'WARNING']); // superseded
    await review(security, '2026-01-01T12:00:00Z', ['CRITICAL']);
    await review(performance, '2026-01-01T11:00:00Z', ['WARNING', 'SUGGESTION', 'SUGGESTION']);

    const pulls = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/pulls` })).json();
    const byId = (id: string) => pulls.find((p: { id: string }) => p.id === id);
    expect(byId(pr.id).findings_counts).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 2 });
    expect(byId(unreviewed!.id).findings_counts).toBeNull();

    await app.close();
  });

  it('M1 findings column: the seeded PR #482 sums its two seeded agents, and re-seeding adds nothing', async () => {
    const app = await appWith(REVIEW_FIXTURE, 'openai', { github: new MockGitHubClient({ pulls: [] }) });
    const [repo] = await pg.handle.db.select().from(t.repos).where(eq(t.repos.fullName, 'acme/payments-api'));

    await seed(pg.handle.db); // second run of the seed (beforeAll ran the first)
    const pulls = (await app.inject({ method: 'GET', url: `/repos/${repo!.id}/pulls` })).json();
    const seeded = pulls.find((p: { number: number }) => p.number === 482);
    // Security Reviewer: 1 CRITICAL + 1 WARNING; Performance Reviewer: 1 WARNING + 2 SUGGESTION.
    expect(seeded.findings_counts).toEqual({ CRITICAL: 1, WARNING: 2, SUGGESTION: 2 });
    expect(seeded.score).toBe(61); // the Security review stays the latest one
    expect(seeded.total_cost_usd).toBeCloseTo(0.0142 + 0.0098, 10);

    await app.close();
  });

  it('M2 seed: skills with history, links on every agent, an enabled imported skill, demo PRs — idempotent', async () => {
    await seed(pg.handle.db); // run again: nothing may be duplicated
    const db = pg.handle.db;
    const skills = await db.select().from(t.skills).where(eq(t.skills.workspaceId, workspaceId));
    const names = skills.map((s) => s.name);
    for (const name of [
      'pr-quality-rubric',
      'no-then-chains',
      'secret-leakage-gate',
      'lethal-trifecta',
      'phantom-api-gate',
      'test-coverage-nudge',
      'branch-coverage-check',
      'mocking-discipline',
      'flaky-test-signals',
      'api-contract-compat',
      'route-signature-gate',
      'breaking-change',
      'response-schema',
      'semver-discipline',
      'deprecation-policy',
    ]) {
      expect(names.filter((n) => n === name), name).toHaveLength(1);
    }

    const rubric = skills.find((s) => s.name === 'pr-quality-rubric')!;
    expect(rubric.version).toBe(5);
    const rubricVersions = await db.select().from(t.skillVersions).where(eq(t.skillVersions.skillId, rubric.id));
    expect(rubricVersions).toHaveLength(5);
    expect(skills.some((s) => s.source === 'imported_file' && s.enabled)).toBe(true);

    const app = await appWith(REVIEW_FIXTURE, 'openai', { github: new MockGitHubClient({ pulls: [] }) });
    const agents = (await app.inject({ method: 'GET', url: '/agents' })).json() as { name: string; skill_count: number }[];
    expect(agents.map((a) => a.name)).toContain('Test Quality Reviewer');
    const seeded = ['General Reviewer', 'Security Reviewer', 'Performance Reviewer', 'Test Quality Reviewer', 'API Contract Reviewer'];
    for (const name of seeded) {
      expect(agents.filter((a) => a.name === name), name).toHaveLength(1);
      expect(agents.find((a) => a.name === name)!.skill_count, name).toBeGreaterThan(0);
    }
    expect(agents.find((a) => a.name === 'API Contract Reviewer')!.skill_count).toBe(4);
    const counts = (await app.inject({ method: 'GET', url: '/skills' })).json() as { name: string; agent_count: number }[];
    const countOf = (n: string) => counts.find((c) => c.name === n)!.agent_count;
    expect(['pr-quality-rubric', 'no-then-chains', 'secret-leakage-gate', 'lethal-trifecta'].map(countOf)).toEqual([3, 1, 1, 1]);
    await app.close();

    const [repo] = await db.select().from(t.repos).where(eq(t.repos.fullName, 'acme/payments-api'));
    for (const number of [483, 484]) {
      const prs = await db.select().from(t.pullRequests).where(eq(t.pullRequests.number, number));
      const pr = prs.find((p) => p.repoId === repo!.id)!;
      expect(prs.filter((p) => p.repoId === repo!.id)).toHaveLength(1);
      const files = await db.select().from(t.prFiles).where(eq(t.prFiles.prId, pr.id));
      expect(files.length, `#${number}`).toBeGreaterThan(0);
      expect(files.every((f) => (f.patch ?? '').startsWith('@@ '))).toBe(true);
      const runs = await db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
      expect(runs).toHaveLength(0);
    }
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

  it('SSE: an unknown run is a 404; a finished run off the bus replays its stored log and ends', async () => {
    const app = await appWith(REVIEW_FIXTURE);
    const missing = await app.inject({
      method: 'GET',
      url: '/runs/00000000-0000-4000-8000-000000000000/events',
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('not_found');

    // A run the bus never saw (as after the buffer expired or a restart).
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const [run] = await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, prId: pr.id, status: 'done' })
      .returning();
    await pg.handle.db.insert(t.runTraces).values({
      runId: run!.id,
      trace: { log: [{ t: '10:00:00', kind: 'info', msg: 'Stored line' }] },
    });

    const sse = await app.inject({ method: 'GET', url: `/runs/${run!.id}/events` });
    expect(sse.statusCode).toBe(200);
    expect(sse.headers['content-type']).toContain('text/event-stream');
    expect(sse.payload).toContain('id: 1\nevent: info\n');
    expect(sse.payload).toContain('"msg":"Stored line"');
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
