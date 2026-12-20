import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Review, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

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
      confidence: 0.95,
      kind: 'finding',
    },
  ],
};

/** A mock LLM that holds every structured call while its gate is closed. */
class GatedLLM extends MockLLMProvider {
  private open: (() => void) | null = null;
  private gate: Promise<void> | null = null;
  close() {
    this.gate = new Promise<void>((r) => (this.open = r));
  }
  release() {
    this.open?.();
    this.gate = null;
  }
  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    if (this.gate) await this.gate;
    return super.completeStructured(req);
  }
}

let seq = 0;
async function setupPr(db: PgFixture['handle']['db'], workspaceId: string) {
  const name = `multi-${seq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 100 + seq,
      title: 'Add config',
      author: 'octocat',
      branch: 'feat/x',
      base: 'main',
      headSha: 'abc123',
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
      body: 'Body.',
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

d('M7 multi-agent runs (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let llm: GatedLLM;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    llm = new GatedLLM('openai', { structured: REVIEW });
    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient({ diff: DIFF }), llm: { openai: llm } },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const db = () => pg.handle.db;
  async function newAgent(name: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: `${name}-${seq++}`, provider: 'openai', model: 'gpt-4.1', system_prompt: 'review' },
    });
    return res.json() as { id: string; name: string };
  }
  const launch = (prId: string, agentIds: string[]) =>
    app.inject({ method: 'POST', url: `/pulls/${prId}/multi-agent-runs`, payload: { agent_ids: agentIds } });
  const read = (id: string) => app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` });
  async function counts() {
    const [m, r] = await Promise.all([db().select().from(t.multiAgentRuns), db().select().from(t.agentRuns)]);
    return { multi: m.length, runs: r.length };
  }

  it('launch answers with ids while runs are running, then each run ends done with a trace; columns follow request order', async () => {
    const pr = await setupPr(db(), workspaceId);
    const [a, b] = [await newAgent('A'), await newAgent('B')];
    llm.close();
    const res = await launch(pr.id, [b.id, a.id, b.id]);
    expect(res.statusCode).toBe(200);
    const started = res.json();
    expect(started.multi_agent_run_id).toBeTruthy();
    expect(started.runs).toHaveLength(2);

    const running = await db().select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
    expect(running.map((r) => r.status)).toEqual(['running', 'running']);
    const mid = (await read(started.multi_agent_run_id)).json();
    expect(mid.columns.map((c: { status: string }) => c.status)).toEqual(['running', 'running']);
    expect(mid.total_cost_usd).toBeNull();

    llm.release();
    await waitForPrRuns(db(), pr.id, { expected: 2 });
    const runs = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();
    expect(runs.map((r: { status: string }) => r.status)).toEqual(['done', 'done']);
    for (const r of started.runs) {
      expect((await app.inject({ method: 'GET', url: `/runs/${r.run_id}/trace` })).statusCode).toBe(200);
    }

    const out = (await read(started.multi_agent_run_id)).json();
    expect(out).toMatchObject({ pr_id: pr.id, pr_title: 'Add config', agent_count: 2 });
    expect(out.columns.map((c: { agent_id: string }) => c.agent_id)).toEqual([b.id, a.id]);
    expect(out.columns[0]).toMatchObject({ status: 'done', agent_name: b.name, score: 65 });
    expect(out.total_cost_usd).toBeGreaterThan(0);
    expect(out.total_duration_ms).not.toBeNull();

    // AC-17: each finding keeps its review, and the review belongs to the column's run and agent.
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    for (const col of out.columns) {
      const review = reviews.find((r: { run_id: string }) => r.run_id === col.run_id);
      expect(review.agent_id).toBe(col.agent_id);
      expect(col.findings).toHaveLength(1);
      expect(col.findings[0].review_id).toBe(review.id);
    }
  });

  it('an unknown agent is 404 and creates no rows; invalid bodies are 422 and create no rows', async () => {
    const pr = await setupPr(db(), workspaceId);
    const a = await newAgent('A');
    const before = await counts();
    expect((await launch(pr.id, [a.id, '99999999-9999-4999-8999-999999999999'])).statusCode).toBe(404);
    expect((await launch(pr.id, [])).statusCode).toBe(422);
    expect((await launch(pr.id, ['abc'])).statusCode).toBe(422);
    const nine = Array.from({ length: 9 }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
    expect((await launch(pr.id, nine)).statusCode).toBe(422);
    expect(await counts()).toEqual(before);
  });

  it('reuses the running run of agent A when A is launched again with B', async () => {
    const pr = await setupPr(db(), workspaceId);
    const [a, b] = [await newAgent('A'), await newAgent('B')];
    llm.close();
    const first = (await launch(pr.id, [a.id])).json();
    const second = (await launch(pr.id, [a.id, b.id])).json();
    llm.release();
    await waitForPrRuns(db(), pr.id, { expected: 2 });

    const aRun = second.runs.find((r: { agent_id: string }) => r.agent_id === a.id);
    expect(aRun.run_id).toBe(first.runs[0].run_id);
    const rows = await db().select().from(t.agentRuns).where(eq(t.agentRuns.prId, pr.id));
    expect(rows).toHaveLength(2);
  });

  it('another workspace gets 404', async () => {
    const pr = await setupPr(db(), workspaceId);
    const [other] = await db().insert(t.workspaces).values({ name: 'Other' }).returning();
    const [row] = await db()
      .insert(t.multiAgentRuns)
      .values({ workspaceId: other!.id, prId: pr.id })
      .returning();
    expect((await read(row!.id)).statusCode).toBe(404);
  });

  it('latest returns the newer multi-run; none is 404', async () => {
    const pr = await setupPr(db(), workspaceId);
    const a = await newAgent('A');
    expect((await app.inject({ method: 'GET', url: `/pulls/${pr.id}/multi-agent-runs/latest` })).statusCode).toBe(404);

    const one = (await launch(pr.id, [a.id])).json();
    await waitForPrRuns(db(), pr.id, { expected: 1 });
    const two = (await launch(pr.id, [a.id])).json();
    await waitForPrRuns(db(), pr.id, { expected: 2 });

    const latest = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/multi-agent-runs/latest` })).json();
    expect(latest.id).toBe(two.multi_agent_run_id);
    expect(latest.id).not.toBe(one.multi_agent_run_id);
  });

  it('a deleted agent keeps its column name', async () => {
    const pr = await setupPr(db(), workspaceId);
    const a = await newAgent('Doomed');
    const started = (await launch(pr.id, [a.id])).json();
    await waitForPrRuns(db(), pr.id, { expected: 1 });
    expect((await app.inject({ method: 'DELETE', url: `/agents/${a.id}` })).statusCode).toBe(200);

    const out = (await read(started.multi_agent_run_id)).json();
    expect(out.columns[0].agent_name).toBe(a.name);
  });

  it('a deleted run and a deleted review both give deleted columns', async () => {
    const pr = await setupPr(db(), workspaceId);
    const [a, b] = [await newAgent('A'), await newAgent('B')];
    const started = (await launch(pr.id, [a.id, b.id])).json();
    await waitForPrRuns(db(), pr.id, { expected: 2 });

    expect((await app.inject({ method: 'DELETE', url: `/runs/${started.runs[0].run_id}` })).statusCode).toBe(200);
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    const bReview = reviews.find((r: { run_id: string }) => r.run_id === started.runs[1].run_id);
    expect((await app.inject({ method: 'DELETE', url: `/reviews/${bReview.id}` })).statusCode).toBe(200);

    const out = (await read(started.multi_agent_run_id)).json();
    expect(out.columns.map((c: { status: string }) => c.status)).toEqual(['deleted', 'deleted']);
    expect(out.columns[0].findings).toEqual([]);
  });

  it('groups: one group with three takes, equal on two reads; deleted agents show deleted takes', async () => {
    const pr = await setupPr(db(), workspaceId);
    const [a, b, c] = [await newAgent('A'), await newAgent('B'), await newAgent('C')];
    const started = (await launch(pr.id, [a.id, b.id, c.id])).json();
    await waitForPrRuns(db(), pr.id, { expected: 3 });

    const first = (await read(started.multi_agent_run_id)).json();
    const second = (await read(started.multi_agent_run_id)).json();
    expect(first.groups).toHaveLength(1);
    expect(first.groups[0].takes.map((x: { kind: string }) => x.kind)).toEqual(['flagged', 'flagged', 'flagged']);
    expect(first.groups[0].conflict).toBe(false);
    expect(second.groups).toEqual(first.groups);

    // Delete one run and one review: their takes are deleted in every group.
    expect((await app.inject({ method: 'DELETE', url: `/runs/${started.runs[0].run_id}` })).statusCode).toBe(200);
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    const bReview = reviews.find((r: { run_id: string }) => r.run_id === started.runs[1].run_id);
    await app.inject({ method: 'DELETE', url: `/reviews/${bReview.id}` });

    const after = (await read(started.multi_agent_run_id)).json();
    expect(after.groups).toHaveLength(1);
    expect(after.groups[0].takes.map((x: { kind: string }) => x.kind)).toEqual(['deleted', 'deleted', 'flagged']);
  });
});
