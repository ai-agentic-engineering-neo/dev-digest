import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, count, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { FakeLlm } from './helpers/eval-fakes.js';
import { caseBody, createAgent, makeEvalApp, type EvalApp } from './helpers/eval-it.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[eval-runs] Docker not available — skipping integration tests.');
}

d('eval runs', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let app: EvalApp;

  beforeAll(async () => {
    pg = await startPg();
    workspaceId = (await seed(pg.handle.db)).workspaceId;
    app = await makeEvalApp(pg.handle.db, new FakeLlm());
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const addCase = async (agentId: string, name: string, over: Record<string, unknown> = {}) =>
    (await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-cases`, payload: caseBody(name, over) })).json();

  async function settled(runId: string) {
    for (let i = 0; i < 100; i++) {
      const res = await app.inject({ method: 'GET', url: `/eval-runs/${runId}` });
      if (res.json().status !== 'running') return res.json();
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('run did not settle');
  }

  async function suite(agentId: string) {
    const res = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
    expect(res.statusCode).toBe(202);
    return settled(res.json().id);
  }

  it('AC-17/AC-21/AC-33: a suite run stores its snapshot and metrics, and writes no review rows', async () => {
    const agentId = await createAgent(app, 'suite agent');
    await addCase(agentId, 'one');
    const db = pg.handle.db;
    const rows = async () => ({
      runs: (await db.select({ n: count() }).from(t.agentRuns))[0]!.n,
      reviews: (await db.select({ n: count() }).from(t.reviews))[0]!.n,
      findings: (await db.select({ n: count() }).from(t.findings))[0]!.n,
    });
    const before = await rows();

    const started = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
    expect(started.statusCode).toBe(202);
    expect(started.json()).toMatchObject({
      scope: 'suite',
      status: 'running',
      case_count: 1,
      agent_version: 1,
      provider: 'openrouter',
      model: 'm-1',
    });
    expect(started.json().dataset_version).toMatch(/^[0-9a-f]{8}$/);

    const detail = await settled(started.json().id);
    expect(detail.status).toBe('done');
    expect(detail.metrics).toMatchObject({ recall: 1, precision: 1, cases_passed: 1, cases_scored: 1 });
    expect(detail.config).toMatchObject({ system_prompt: 'You review.', skills: [] });
    expect(detail.cases[0]).toMatchObject({ name: 'one', status: 'pass', matched: [0], expected_count: 1 });
    expect(await rows()).toEqual(before);
  });

  it('AC-15: deleting a case keeps the run detail', async () => {
    const agentId = await createAgent(app, 'delete agent');
    const c = await addCase(agentId, 'to delete');
    const detail = await suite(agentId);
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` })).statusCode).toBe(200);
    const after = await app.inject({ method: 'GET', url: `/eval-runs/${detail.id}` });
    expect(after.json().cases.map((x: { name: string }) => x.name)).toEqual(['to delete']);
  });

  it('AC-22/AC-29: a draft-only agent cannot run a suite but can run the draft as a case', async () => {
    const agentId = await createAgent(app, 'draft only');
    const c = await addCase(agentId, 'draft', { status: 'draft' });
    const suiteRes = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
    expect(suiteRes.statusCode).toBe(409);
    expect(suiteRes.json().error.code).toBe('no_eval_cases');
    const run = await app.inject({ method: 'POST', url: `/eval-cases/${c.id}/run` });
    expect(run.statusCode).toBe(202);
    const detail = await settled(run.json().id);
    expect(detail).toMatchObject({ scope: 'case', case_count: 1 });
  });

  it('AC-28: reapInterrupted fails a running run as interrupted', async () => {
    const agentId = await createAgent(app, 'reap agent');
    const [run] = await pg.handle.db
      .insert(t.evalRuns)
      .values({
        workspaceId,
        agentId,
        scope: 'suite',
        provider: 'openrouter',
        model: 'm',
        agentVersion: 1,
        datasetVersion: 'abcd1234',
        configSnapshot: { provider: 'openrouter', model: 'm', system_prompt: 'p', strategy: 'single-pass', skills: [] },
        caseCount: 0,
      })
      .returning();
    expect(await app.container.evalService.reapInterrupted()).toBeGreaterThanOrEqual(1);
    const detail = (await app.inject({ method: 'GET', url: `/eval-runs/${run!.id}` })).json();
    expect(detail).toMatchObject({ status: 'failed', error: 'interrupted' });
  });

  it('AC-30/AC-32/AC-34/AC-35: case runs stay out of the summary; history lists both; days is validated', async () => {
    const agentId = await createAgent(app, 'summary agent');
    const c = await addCase(agentId, 'only');
    const suiteDetail = await suite(agentId);
    const caseRun = await app.inject({ method: 'POST', url: `/eval-cases/${c.id}/run` });
    await settled(caseRun.json().id);

    const history = (await app.inject({ method: 'GET', url: `/agents/${agentId}/eval-runs` })).json();
    expect(history.map((r: { scope: string }) => r.scope)).toEqual(['case', 'suite']);

    const summary = (await app.inject({ method: 'GET', url: `/evals/agents/${agentId}` })).json();
    expect(summary).toMatchObject({ days: 30, active_case_count: 1, latest: { id: suiteDetail.id }, alert: null });
    expect(summary.runs).toHaveLength(2);
    expect(summary.trend).toHaveLength(1);

    const bad = await app.inject({ method: 'GET', url: `/evals/agents/${agentId}?days=5` });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.code).toBe('validation_error');
  });

  it('AC-34: three suite runs on different days give deltas and an ordered trend', async () => {
    const agentId = await createAgent(app, 'trend agent');
    await addCase(agentId, 'only');
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await suite(agentId)).id);
    const db = pg.handle.db;
    for (const [i, id] of ids.entries()) {
      await db
        .update(t.evalRuns)
        .set({ ranAt: new Date(Date.now() - (3 - i) * 86_400_000) })
        .where(eq(t.evalRuns.id, id));
    }
    const summary = (await app.inject({ method: 'GET', url: `/evals/agents/${agentId}?days=30` })).json();
    expect(summary.trend.map((p: { run_id: string }) => p.run_id)).toEqual(ids);
    expect(summary.latest.id).toBe(ids[2]);
    expect(summary.previous.id).toBe(ids[1]);
    expect(summary.deltas).toMatchObject({ recall: 0, invalid_citations: 0, cases_passed: 0 });
  });

  it('AC-37: the dashboard lists agents with cases, with a sparkline, and recent runs', async () => {
    const withCases = await createAgent(app, 'dash with');
    const without = await createAgent(app, 'dash without');
    await addCase(withCases, 'only');
    await suite(withCases);
    const dash = (await app.inject({ method: 'GET', url: '/evals/dashboard' })).json();
    const ids = dash.agents.map((a: { agent_id: string }) => a.agent_id);
    expect(ids).toContain(withCases);
    expect(ids).not.toContain(without);
    const row = dash.agents.find((a: { agent_id: string }) => a.agent_id === withCases);
    expect(row.sparkline).toEqual([1]);
    expect(dash.recent_runs.length).toBeGreaterThan(0);
  });

  it('AC-24: a second running run of the agent is 409 eval_run_in_progress', async () => {
    const agentId = await createAgent(app, 'busy agent');
    await addCase(agentId, 'only');
    await pg.handle.db.insert(t.evalRuns).values({
      workspaceId,
      agentId,
      scope: 'suite',
      provider: 'openrouter',
      model: 'm',
      agentVersion: 1,
      datasetVersion: 'abcd1234',
      configSnapshot: {},
      caseCount: 0,
    });
    const res = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('eval_run_in_progress');
    const runningRows = await pg.handle.db
      .select({ n: count() })
      .from(t.evalRuns)
      .where(and(eq(t.evalRuns.agentId, agentId), eq(t.evalRuns.status, 'running')));
    expect(runningRows[0]!.n).toBe(1);
  });
});
