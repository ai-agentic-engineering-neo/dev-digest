import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { ReviewRepository } from '../src/modules/reviews/repository.js';
import { AgentEstimates, MultiAgentRun, MultiAgentRunList, type Review } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const REVIEW: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded key.',
  score: 42,
  findings: [
    {
      id: 'f1',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live key is committed.',
      suggestion: 'Use an env var.',
      confidence: 0.95,
      kind: 'finding',
    },
  ],
};

let seq = 0;

d('multi-agent review (Testcontainers pg)', () => {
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

  // Built per test, so in-flight rows a test inserts are not touched by the boot reaper.
  const appWith = () =>
    buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
        // Hermetic: no real keys, whatever the developer has locally.
        secrets: { get: async () => undefined } as never,
      },
    });
  type App = Awaited<ReturnType<typeof appWith>>;

  async function setupPr() {
    const name = `multi-${seq++}`;
    const db = pg.handle.db;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 7,
        title: 'Add rate limiting',
        author: 'a',
        branch: 'feat',
        base: 'main',
        headSha: 'abc',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    await db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/config.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
    });
    return pr!;
  }

  async function createAgent(app: App, name: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: `${name}-${seq++}`, provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
    });
    return res.json() as { id: string; name: string };
  }

  const start = (app: App, prId: string, payload: unknown) =>
    app.inject({ method: 'POST', url: `/pulls/${prId}/review`, payload: payload as never });

  const counts = async (prId: string) => ({
    runs: (await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, prId))).length,
    groups: (await pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.prId, prId))).length,
  });

  it('agentIds starts one run per distinct agent, links them in selection order and returns the group id', async () => {
    const app = await appWith();
    const pr = await setupPr();
    const a = await createAgent(app, 'A');
    const b = await createAgent(app, 'B');

    const res = await start(app, pr.id, { agentIds: [b.id, a.id, b.id] });
    // Expect: 200 with a group id and two entries (duplicate collapsed), selection order kept.
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.multi_agent_run_id).toEqual(expect.any(String));
    expect(body.runs.map((r: { agent_id: string }) => r.agent_id)).toEqual([b.id, a.id]);

    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });
    const got = await app.inject({ method: 'GET', url: `/multi-agent-runs/${body.multi_agent_run_id}` });
    expect(got.statusCode).toBe(200);
    const run = MultiAgentRun.parse(got.json());
    // Expect: columns in selection order, done, PR info, never-indexed repo is diff-only.
    expect(run.columns.map((c) => c.agent_name)).toEqual([b.name, a.name]);
    expect(run.status).toBe('done');
    expect(run.agent_count).toBe(2);
    expect(run.pr_number).toBe(7);
    expect(run.pr_title).toBe('Add rate limiting');
    expect(run.diff_only).toBe(true);
    expect(run.columns.every((c) => c.findings.length === 1)).toBe(true);
    // Expect: the same finding from both agents is one group of two, one duplicate.
    expect(run.groups).toHaveLength(1);
    expect(run.groups[0]!.members).toHaveLength(2);
    expect(run.duplicates_grouped).toBe(1);
    expect(run.conflicts).toHaveLength(1);
    expect(run.conflicts[0]!.conflict).toBe(false);
    expect(run.total_cost_usd === null || run.total_cost_usd > 0).toBe(true);
    await app.close();
  });

  it('legacy agentId and all behave as before: no group, null id', async () => {
    const app = await appWith();
    const pr = await setupPr();
    const a = await createAgent(app, 'L');
    const res = await start(app, pr.id, { agentId: a.id });
    // Expect: one run, no multi-agent run id, no group row.
    expect(res.statusCode).toBe(200);
    expect(res.json().multi_agent_run_id).toBeNull();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect((await counts(pr.id)).groups).toBe(0);
    await app.close();
  });

  it('rejects an empty list, more than 10 distinct ids and agentIds mixed with agentId/all with 422, starting nothing', async () => {
    const app = await appWith();
    const pr = await setupPr();
    const a = await createAgent(app, 'V');
    const eleven = Array.from({ length: 11 }, () => randomUUID());
    for (const payload of [
      { agentIds: [] },
      { agentIds: eleven },
      { agentIds: [a.id], agentId: a.id },
      { agentIds: [a.id], all: true },
    ]) {
      const res = await start(app, pr.id, payload);
      // Expect: validation error per payload.
      expect(res.statusCode).toBe(422);
    }
    // Expect: nothing started.
    expect(await counts(pr.id)).toEqual({ runs: 0, groups: 0 });
    await app.close();
  });

  it('an unknown agent id is 404 and a disabled one 409 agent_disabled; nothing starts either way', async () => {
    const app = await appWith();
    const pr = await setupPr();
    const ok = await createAgent(app, 'Ok');
    const off = await createAgent(app, 'Off');
    await app.inject({ method: 'PUT', url: `/agents/${off.id}`, payload: { enabled: false } });

    const missing = await start(app, pr.id, { agentIds: [ok.id, randomUUID()] });
    // Expect: 404 although the first agent is fine.
    expect(missing.statusCode).toBe(404);
    const disabled = await start(app, pr.id, { agentIds: [ok.id, off.id] });
    // Expect: 409 with the code, and no run for the enabled agent either.
    expect(disabled.statusCode).toBe(409);
    expect(disabled.json().error.code).toBe('agent_disabled');
    expect(await counts(pr.id)).toEqual({ runs: 0, groups: 0 });
    await app.close();
  });

  it('an unknown PR is 404 and creates no multi-agent run', async () => {
    const app = await appWith();
    const a = await createAgent(app, 'P');
    const before = (await pg.handle.db.select().from(t.multiAgentRuns)).length;
    const res = await start(app, randomUUID(), { agentIds: [a.id] });
    // Expect: 404 and the group table unchanged.
    expect(res.statusCode).toBe(404);
    expect((await pg.handle.db.select().from(t.multiAgentRuns)).length).toBe(before);
    await app.close();
  });

  it('an agent already running on the PR is linked to its existing run, marked reused', async () => {
    const app = await appWith();
    const db = pg.handle.db;
    const pr = await setupPr();
    const a = await createAgent(app, 'Busy');
    const b = await createAgent(app, 'Free');
    const [inFlight] = await db
      .insert(t.agentRuns)
      .values({ workspaceId, prId: pr.id, agentId: a.id, status: 'running' })
      .returning();

    const res = await start(app, pr.id, { agentIds: [a.id, b.id] });
    const body = res.json();
    // Expect: first entry reused with the existing run id, second is new.
    expect(body.runs[0]).toMatchObject({ run_id: inFlight!.id, reused: true });
    expect(body.runs[1].reused).toBe(false);
    // Expect: both are linked to the group, reused one included.
    const links = await db
      .select()
      .from(t.multiAgentRunAgents)
      .where(eq(t.multiAgentRunAgents.multiAgentRunId, body.multi_agent_run_id));
    expect(links.map((l) => l.agentRunId).sort()).toEqual([inFlight!.id, body.runs[1].run_id].sort());
    await app.close();
  });

  it('a queued run can be cancelled through the API', async () => {
    const app = await appWith();
    const pr = await setupPr();
    const [queued] = await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, prId: pr.id, status: 'queued' })
      .returning();
    const res = await app.inject({ method: 'POST', url: `/runs/${queued!.id}/cancel` });
    // Expect: only that run is cancelled, with finished_at.
    expect(res.statusCode).toBe(200);
    const [row] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, queued!.id));
    expect(row!.status).toBe('cancelled');
    expect(row!.finishedAt).not.toBeNull();
    await app.close();
  });

  it('a restart while runs are in flight leaves the group failed, not running', async () => {
    const app = await appWith();
    const db = pg.handle.db;
    const pr = await setupPr();
    const [grp] = await db.insert(t.multiAgentRuns).values({ workspaceId, prId: pr.id }).returning();
    const [q, r] = await db
      .insert(t.agentRuns)
      .values([
        { workspaceId, prId: pr.id, status: 'queued' },
        { workspaceId, prId: pr.id, status: 'running' },
      ])
      .returning();
    await db.insert(t.multiAgentRunAgents).values([
      { multiAgentRunId: grp!.id, agentRunId: q!.id, position: 0, agentName: 'Q' },
      { multiAgentRunId: grp!.id, agentRunId: r!.id, position: 1, agentName: 'R' },
    ]);

    await new ReviewRepository(db).reapStaleRunningRuns();

    const run = MultiAgentRun.parse(
      (await app.inject({ method: 'GET', url: `/multi-agent-runs/${grp!.id}` })).json(),
    );
    // Expect: failed with the restart error on each column.
    expect(run.status).toBe('failed');
    expect(run.columns.map((c) => c.error)).toEqual([
      'Server restarted while the run was in flight',
      'Server restarted while the run was in flight',
    ]);
    await app.close();
  });

  it('unknown and foreign multi-agent runs are 404; the PR list is newest first', async () => {
    const app = await appWith();
    const db = pg.handle.db;
    const pr = await setupPr();
    const a = await createAgent(app, 'Lst');

    const first = (await start(app, pr.id, { agentIds: [a.id] })).json();
    await waitForPrRuns(db, pr.id, { expected: 1 });
    const second = (await start(app, pr.id, { agentIds: [a.id] })).json();
    await waitForPrRuns(db, pr.id, { expected: 2 });

    const list = MultiAgentRunList.parse(
      (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/multi-agent-runs` })).json(),
    );
    // Expect: both runs, newest first, with agent count and status.
    expect(list.runs.map((x) => x.id)).toEqual([second.multi_agent_run_id, first.multi_agent_run_id]);
    expect(list.runs[0]).toMatchObject({ agent_count: 1, status: 'done' });

    const [otherWs] = await db.insert(t.workspaces).values({ name: `foreign-${seq++}` }).returning();
    const [foreign] = await db
      .insert(t.multiAgentRuns)
      .values({ workspaceId: otherWs!.id, prId: pr.id })
      .returning();
    for (const id of [randomUUID(), foreign!.id]) {
      // Expect: unknown and foreign look the same.
      expect((await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` })).statusCode).toBe(404);
    }
    // Expect: unknown PR is 404 on the list too.
    expect((await app.inject({ method: 'GET', url: `/pulls/${randomUUID()}/multi-agent-runs` })).statusCode).toBe(404);
    await app.close();
  });

  it('a deleted agent keeps its column and the name recorded at start', async () => {
    const app = await appWith();
    const pr = await setupPr();
    const a = await createAgent(app, 'Gone');
    const body = (await start(app, pr.id, { agentIds: [a.id] })).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    await app.inject({ method: 'DELETE', url: `/agents/${a.id}` });

    const run = MultiAgentRun.parse(
      (await app.inject({ method: 'GET', url: `/multi-agent-runs/${body.multi_agent_run_id}` })).json(),
    );
    // Expect: column present, agent id null, name from the link row.
    expect(run.columns).toHaveLength(1);
    expect(run.columns[0]).toMatchObject({ agent_id: null, agent_name: a.name });
    await app.close();
  });

  it('estimates are the median of the last 10 done runs, ignoring null costs; none means null', async () => {
    const app = await appWith();
    const db = pg.handle.db;
    const pr = await setupPr();
    const a = await createAgent(app, 'Est');
    const fresh = await createAgent(app, 'Fresh');
    await db.insert(t.agentRuns).values([
      { workspaceId, prId: pr.id, agentId: a.id, status: 'done', durationMs: 1000, costUsd: null },
      { workspaceId, prId: pr.id, agentId: a.id, status: 'done', durationMs: 3000, costUsd: 0.1 },
      { workspaceId, prId: pr.id, agentId: a.id, status: 'done', durationMs: 2000, costUsd: 0.3 },
      { workspaceId, prId: pr.id, agentId: a.id, status: 'failed', durationMs: 99999, costUsd: 9 },
    ]);

    const { estimates } = AgentEstimates.parse(
      (await app.inject({ method: 'GET', url: '/multi-agent/estimates' })).json(),
    );
    // Expect: median duration 2000, median of the known costs 0.2, failed run ignored.
    expect(estimates.find((e) => e.agent_id === a.id)).toEqual({
      agent_id: a.id,
      duration_ms: 2000,
      cost_usd: expect.closeTo(0.2),
      sample_size: 3,
    });
    // Expect: an agent without runs has no estimate.
    expect(estimates.find((e) => e.agent_id === fresh.id)).toEqual({
      agent_id: fresh.id,
      duration_ms: null,
      cost_usd: null,
      sample_size: 0,
    });
    await app.close();
  });
});
