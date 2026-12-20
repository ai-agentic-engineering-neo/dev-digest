import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

d('M7 agent estimates (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await buildApp({ config: config(), db: pg.handle.db });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const db = () => pg.handle.db;

  async function newAgent(model = 'model-a') {
    const [row] = await db()
      .insert(t.agents)
      .values({ workspaceId, name: `Est-${seq++}`, provider: 'openai', model, systemPrompt: 'x' })
      .returning();
    return row!;
  }
  async function newPr() {
    const [repo] = await db()
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: `est-${seq}`, fullName: `acme/est-${seq++}` })
      .returning();
    const [pr] = await db()
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 'T',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'sha',
        additions: 0,
        deletions: 0,
        filesCount: 0,
        status: 'needs_review',
      })
      .returning();
    return pr!;
  }
  let clock = Date.parse('2026-01-01T00:00:00Z');
  async function addRun(
    agentId: string,
    prId: string,
    v: { status?: string; source?: 'local' | 'ci'; model?: string; ms?: number | null; cost?: number | null },
  ) {
    clock += 60_000;
    const [row] = await db()
      .insert(t.agentRuns)
      .values({
        workspaceId,
        agentId,
        prId,
        ranAt: new Date(clock),
        provider: 'openai',
        model: v.model ?? 'model-a',
        status: v.status ?? 'done',
        source: v.source ?? 'local',
        durationMs: v.ms === undefined ? 1000 : v.ms,
        costUsd: v.cost === undefined ? 0.01 : v.cost,
      })
      .returning();
    return row!;
  }
  async function addReview(runId: string, agentId: string, prId: string, kind: 'summary' | 'review', summary: string) {
    clock += 60_000;
    await db()
      .insert(t.reviews)
      .values({ workspaceId, prId, agentId, runId, kind, summary, createdAt: new Date(clock) });
  }
  const estimates = (prId: string, ids: string[]) =>
    app.inject({ method: 'GET', url: `/agents/estimates?pr_id=${prId}&agent_ids=${ids.join(',')}` });

  it('this PR: the latest run wins over an older one (8200 ms, $0.06)', async () => {
    const [a, pr] = [await newAgent(), await newPr()];
    await addRun(a.id, pr.id, { ms: 9000, cost: 0.09 });
    await addRun(a.id, pr.id, { ms: 8200, cost: 0.06 });
    const [e] = (await estimates(pr.id, [a.id])).json();
    expect(e).toMatchObject({ agent_id: a.id, duration_ms: 8200, cost_usd: 0.06, basis: 'this_pr', sample: 1 });
  });

  it('history: medians of the agent runs on other PRs (8000 ms, $0.05, sample 3)', async () => {
    const [a, pr, other] = [await newAgent(), await newPr(), await newPr()];
    await addRun(a.id, other.id, { ms: 7000, cost: 0.04 });
    await addRun(a.id, other.id, { ms: 8000, cost: 0.05 });
    await addRun(a.id, other.id, { ms: 9000, cost: 0.06 });
    // ignored: failed, ci and unknown cost
    await addRun(a.id, other.id, { status: 'failed', ms: 100, cost: null });
    await addRun(a.id, other.id, { source: 'ci', ms: 100, cost: 0.9 });
    const [e] = (await estimates(pr.id, [a.id])).json();
    expect(e).toMatchObject({ duration_ms: 8000, cost_usd: 0.05, basis: 'history', sample: 3 });
  });

  it('none: a new agent, and an agent whose only runs used an older model', async () => {
    const [fresh, moved, pr] = [await newAgent(), await newAgent('model-new'), await newPr()];
    await addRun(moved.id, pr.id, { model: 'model-old' });
    const out = (await estimates(pr.id, [fresh.id, moved.id])).json();
    for (const e of out) {
      expect(e).toMatchObject({ duration_ms: null, cost_usd: null, basis: 'none', sample: 0 });
    }
  });

  it('last_summary: from a done run on this PR; a newer summary-kind review is ignored; another PR gives null', async () => {
    const [a, pr, other] = [await newAgent(), await newPr(), await newPr()];
    const run = await addRun(a.id, pr.id, {});
    await addReview(run.id, a.id, pr.id, 'review', 'The review summary');
    const run2 = await addRun(a.id, pr.id, {});
    await addReview(run2.id, a.id, pr.id, 'summary', 'A newer summary-kind text');

    expect((await estimates(pr.id, [a.id])).json()[0].last_summary).toBe('The review summary');
    expect((await estimates(other.id, [a.id])).json()[0].last_summary).toBeNull();
  });

  it('51 ids give 422', async () => {
    const pr = await newPr();
    const ids = Array.from({ length: 51 }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
    expect((await estimates(pr.id, ids)).statusCode).toBe(422);
  });
});
