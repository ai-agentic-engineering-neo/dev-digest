import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('POST /eval-runs/:id/promote (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let app: FastifyInstance;
  const db = () => pg.handle.db;

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      // Hermetic: no real keys.
      overrides: { secrets: { get: async () => undefined } as never },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  /** Agent v1 (P1) + a run frozen with P1, then PUT to P2 (v2). */
  async function setup(status: 'succeeded' | 'partial' | 'cancelled' | 'failed' | 'running' = 'succeeded') {
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: `Promote ${randomUUID().slice(0, 6)}`, provider: 'openai', model: 'gpt-4.1', system_prompt: 'P1' },
      })
    ).json() as { id: string };
    const run = await insertRun(agent.id, status, 'P1', 1);
    const put = await app.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { system_prompt: 'P2' } });
    expect(put.json().version).toBe(2);
    return { agentId: agent.id, runId: run };
  }

  async function insertRun(agentId: string, status: 'succeeded' | 'partial' | 'cancelled' | 'failed' | 'running', prompt: string, agentVersion: number) {
    const [row] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId,
        agentId,
        status,
        datasetVersion: 1,
        caseCount: 0,
        agentVersion,
        provider: 'openai',
        model: 'gpt-4.1',
        strategy: 'single-pass',
        snapshot: { system_prompt: prompt, skills: [], cases: [] },
      })
      .returning();
    return row!.id;
  }

  const promote = (runId: string, expected: number) =>
    app.inject({ method: 'POST', url: `/eval-runs/${runId}/promote`, payload: { expected_agent_version: expected } });

  it('restores only the prompt, bumps the version and records it', async () => {
    const { agentId, runId } = await setup();
    const before = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json();
    const res = await promote(runId, 2);
    // 200 with the version transition and the source version.
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ agent_id: agentId, agent_version_before: 2, agent_version_after: 3, restored_from_version: 1 });
    const after = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json();
    // Prompt restored, other config unchanged.
    expect(after).toMatchObject({ system_prompt: 'P1', version: 3, provider: before.provider, model: before.model, strategy: before.strategy });
    const versions = (await app.inject({ method: 'GET', url: `/agents/${agentId}/versions` })).json();
    // v3 recorded with the restored prompt.
    expect(versions[0]).toMatchObject({ version: 3, config: { system_prompt: 'P1' } });
  });

  it('409 already_current on repeat, and agent_changed wins over equality', async () => {
    const { agentId, runId } = await setup();
    await promote(runId, 2);
    const again = await promote(runId, 3);
    // Same prompt at the current version: already_current, no new version.
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('already_current');
    const stale = await promote(runId, 2);
    // Stale version with an equal prompt: agent_changed with the current version.
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe('agent_changed');
    expect(stale.json().error.details.current_version).toBe(3);
    // Still v3.
    expect((await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json().version).toBe(3);
  });

  it('404s for an unknown run, another workspace and a deleted agent', async () => {
    const { agentId, runId } = await setup();
    // Unknown uuid.
    expect((await promote(randomUUID(), 1)).statusCode).toBe(404);
    const [other] = await db().insert(t.workspaces).values({ name: `other-${randomUUID().slice(0, 6)}` }).returning();
    await db().update(t.evalRuns).set({ workspaceId: other!.id }).where(eq(t.evalRuns.id, runId));
    // The run now belongs to another workspace.
    expect((await promote(runId, 2)).statusCode).toBe(404);
    await db().update(t.evalRuns).set({ workspaceId }).where(eq(t.evalRuns.id, runId));
    await app.inject({ method: 'DELETE', url: `/agents/${agentId}` });
    // Agent deleted (runs go with it).
    expect((await promote(runId, 2)).statusCode).toBe(404);
  });

  it('422 run_not_promotable for cancelled and failed runs, agent unchanged', async () => {
    for (const status of ['cancelled', 'failed'] as const) {
      const { agentId } = await setup();
      const runId = await insertRun(agentId, status, 'P1', 1);
      const res = await promote(runId, 2);
      // Not promotable, and nothing changed.
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('run_not_promotable');
      expect((await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json()).toMatchObject({ version: 2, system_prompt: 'P2' });
    }
  });

  it('a running run of the agent is left untouched by a promote', async () => {
    const { agentId, runId } = await setup();
    // Inserted after buildApp so the boot reaper does not fail it.
    const runningId = await insertRun(agentId, 'running', 'P2', 2);
    const res = await promote(runId, 2);
    expect(res.statusCode).toBe(200);
    const [running] = await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, runningId));
    // Status, snapshot and recorded version stay as frozen.
    expect(running).toMatchObject({ status: 'running', agentVersion: 2, snapshot: { system_prompt: 'P2', skills: [], cases: [] } });
  });

  it('two concurrent promotes with the same expected version: one wins', async () => {
    const { agentId, runId } = await setup();
    const results = await Promise.all([promote(runId, 2), promote(runId, 2)]);
    const codes = results.map((r) => r.statusCode).sort();
    // Exactly one 200 and one 409 agent_changed.
    expect(codes).toEqual([200, 409]);
    expect(results.find((r) => r.statusCode === 409)!.json().error.code).toBe('agent_changed');
    // One new version row only (v1, v2, v3).
    expect(await db().select().from(t.agentVersions).where(eq(t.agentVersions.agentId, agentId))).toHaveLength(3);
  });
});
