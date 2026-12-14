import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { EvalRepository } from '../src/modules/eval/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const DIFF = `diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,`;
const REVIEW = {
  verdict: 'request_changes',
  summary: 's',
  score: 40,
  findings: [
    { id: 'f1', severity: 'CRITICAL', category: 'security', title: 'Hardcoded key', file: 'src/config.ts', start_line: 11, end_line: 11, rationale: 'r', confidence: 0.9, kind: 'finding' },
  ],
};
const EXP = [{ kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11 }];
const CASE_BODY = (name: string, extra: object = {}) => ({
  name,
  input_diff: DIFF,
  pr_meta: { title: 'Add config', description: 'desc' },
  expectations: EXP,
  ...extra,
});
const caseFile = (name: string, title = 'Add config') => ({
  schema_version: 1,
  name,
  pr_meta: { title, description: 'desc' },
  diff: DIFF,
  expectations: EXP,
});
const importBody = (cases: unknown[], replace: string[] = []) => ({
  files: [{ name: 'x.case.json', content: JSON.stringify(cases) }],
  replace,
});

d('skill evals (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let app: FastifyInstance;
  let seq = 0;
  const db = () => pg.handle.db;

  const build = () =>
    buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: {
        // Hermetic: no real keys, whatever the developer has in ~/.devdigest/secrets.json.
        secrets: { get: async () => undefined } as never,
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
      },
    });

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await build();
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const post = (url: string, payload: unknown) => app.inject({ method: 'POST', url, payload: payload as object });
  const get = (url: string) => app.inject({ method: 'GET', url });

  async function newSkill(over: object = {}) {
    const res = await post('/skills', { name: `skill-${seq++}`, description: 'd', type: 'rubric', body: 'SKILL BODY', ...over });
    return res.json() as { id: string; name: string };
  }
  async function newAgent(over: object = {}) {
    const res = await post('/agents', { name: `Host ${seq++}`, provider: 'openai', model: 'gpt-4.1', system_prompt: 'HOST PROMPT', ...over });
    return res.json() as { id: string };
  }
  const datasetVersion = async (skillId: string) =>
    (await db().select().from(t.evalSkillDatasets).where(eq(t.evalSkillDatasets.skillId, skillId)))[0]?.version ?? 0;
  async function waitRun(id: string, ms = 8000) {
    const end = Date.now() + ms;
    for (;;) {
      const body = (await get(`/eval-runs/${id}`)).json();
      if (body.status !== 'running' || Date.now() > end) return body;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  /** Insert a `running` run directly, so two owners can be "in flight" at once. */
  async function insertRunning(owner: { agentId?: string; skillId?: string; hostAgentId?: string }) {
    const [row] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId,
        ownerKind: owner.skillId ? 'skill' : 'agent',
        agentId: owner.agentId ?? null,
        skillId: owner.skillId ?? null,
        hostAgentId: owner.hostAgentId ?? null,
        status: 'running',
        datasetVersion: 1,
        caseCount: 1,
        agentVersion: 1,
        provider: 'openai',
        model: 'gpt-4.1',
        strategy: 'single-pass',
        snapshot: { system_prompt: 'p', skills: [], cases: [] },
      })
      .returning({ id: t.evalRuns.id });
    return row!.id;
  }
  const finishRun = (id: string) =>
    db().update(t.evalRuns).set({ status: 'cancelled' }).where(eq(t.evalRuns.id, id));

  it('creates, edits and deletes skill cases: confirmed, version +1 each, name clash is 409', async () => {
    const skill = await newSkill();
    const res = await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('one'));
    // Created confirmed and owned by the skill; dataset version 1.
    expect(res.statusCode).toBe(201);
    const c = res.json();
    expect(c).toMatchObject({ status: 'confirmed', skill_id: skill.id, agent_id: null });
    expect(await datasetVersion(skill.id)).toBe(1);

    // A second case with the same name is a 409 and changes nothing.
    expect((await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('one'))).statusCode).toBe(409);
    expect(await datasetVersion(skill.id)).toBe(1);

    // Edit bumps to 2, delete bumps to 3.
    const patched = await app.inject({ method: 'PATCH', url: `/eval-cases/${c.id}`, payload: { notes: 'n', pr_meta: { title: 'New', description: null } } });
    expect(patched.statusCode).toBe(200);
    expect(await datasetVersion(skill.id)).toBe(2);
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${c.id}` })).statusCode).toBe(200);
    expect(await datasetVersion(skill.id)).toBe(3);
  });

  it('rejects a finding link on a skill case with 422 invalid_case', async () => {
    const skill = await newSkill();
    const res = await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('x', { source_finding_id: randomUUID() }));
    // Field names the problem.
    expect(res.statusCode).toBe(422);
    expect(res.json().error.details).toMatchObject({ field: 'source_finding_id' });
  });

  it('never mixes skill cases into an agent list or agent cases into a skill list', async () => {
    const skill = await newSkill();
    const agent = await newAgent();
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('skill-case'));
    await post(`/agents/${agent.id}/eval-cases`, CASE_BODY('agent-case'));
    const skillList = (await get(`/skills/${skill.id}/eval-cases`)).json();
    const agentList = (await get(`/agents/${agent.id}/eval-cases`)).json();
    // Each owner sees only its own case.
    expect(skillList.map((c: { name: string }) => c.name)).toEqual(['skill-case']);
    expect(agentList.map((c: { name: string }) => c.name)).toEqual(['agent-case']);
  });

  it('cascades cases and runs when the skill is deleted', async () => {
    const skill = await newSkill();
    const host = await newAgent();
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('c'));
    const run = (await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: host.id })).json();
    await waitRun(run.run_id);
    expect((await app.inject({ method: 'DELETE', url: `/skills/${skill.id}` })).statusCode).toBe(200);
    // Cases, runs and the dataset row are gone.
    expect(await db().select().from(t.evalCases).where(eq(t.evalCases.skillId, skill.id))).toHaveLength(0);
    expect(await db().select().from(t.evalRuns).where(eq(t.evalRuns.skillId, skill.id))).toHaveLength(0);
    expect(await datasetVersion(skill.id)).toBe(0);
  });

  it('previews without persisting, imports new/changed(with replace), bumps once, and exports back as all same', async () => {
    const skill = await newSkill();
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('keep'));
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('edit-me'));
    const before = await datasetVersion(skill.id);
    const cases = [caseFile('keep'), caseFile('edit-me', 'Changed title'), caseFile('fresh'), { ...caseFile('bad'), diff: 'nope' }];

    const preview = (await post(`/skills/${skill.id}/eval-cases/import/preview`, importBody(cases))).json();
    // Statuses per case; nothing written.
    expect(preview.items.map((i: { status: string }) => i.status)).toEqual(['same', 'changed', 'new', 'invalid']);
    expect(preview.items[3]).toMatchObject({ field: 'diff' });
    expect(await datasetVersion(skill.id)).toBe(before);
    expect((await get(`/skills/${skill.id}/eval-cases`)).json()).toHaveLength(2);

    const res = (await post(`/skills/${skill.id}/eval-cases/import`, importBody(cases, ['edit-me']))).json();
    // 1 saved, 1 replaced, 1 skipped (same), 1 invalid; version +1 once.
    expect(res).toMatchObject({ saved: 1, replaced: 1, skipped: 1, invalid: 1, dataset_version: before + 1 });
    const list = (await get(`/skills/${skill.id}/eval-cases`)).json();
    expect(list.map((c: { name: string }) => c.name).sort()).toEqual(['edit-me', 'fresh', 'keep']);
    expect(list.find((c: { name: string }) => c.name === 'edit-me').pr_meta.title).toBe('Changed title');

    // Export, then import it again: every case is `same`.
    const exported = (await get(`/skills/${skill.id}/eval-cases/export`)).json();
    expect(exported.map((c: { name: string }) => c.name)).toEqual(['edit-me', 'fresh', 'keep']);
    const again = (await post(`/skills/${skill.id}/eval-cases/import/preview`, importBody(exported))).json();
    expect(again.items.every((i: { status: string }) => i.status === 'same')).toBe(true);
  });

  it('rolls an import transaction back as a whole', async () => {
    const skill = await newSkill();
    const repo = new EvalRepository(db());
    const rec = (name: string) => ({
      name, status: 'confirmed' as const, inputDiff: DIFF, inputFiles: [], prMeta: { title: 't', description: null },
      expectations: [{ kind: 'must_find' as const, file: 'src/config.ts', start_line: 11, end_line: 11 }], sourceFindingId: null, notes: null,
    });
    await repo
      .withTx(async (tx) => {
        await repo.importCases(tx, workspaceId, skill.id, [rec('a'), rec('b')], [], new Date());
        throw new Error('boom');
      })
      .catch(() => undefined);
    // The failure after the inserts leaves no case behind.
    expect(await db().select().from(t.evalCases).where(eq(t.evalCases.skillId, skill.id))).toHaveLength(0);
  });

  it('answers 404 for another workspace\'s skill on every skill route', async () => {
    const [other] = await db().insert(t.workspaces).values({ name: `other-${seq++}` }).returning();
    const [foreign] = await db()
      .insert(t.skills)
      .values({ workspaceId: other!.id, name: 'foreign', description: 'd', type: 'rubric', source: 'manual', body: 'b' })
      .returning();
    const host = await newAgent();
    const id = foreign!.id;
    const codes = [
      (await get(`/skills/${id}/eval-cases`)).statusCode,
      (await post(`/skills/${id}/eval-cases`, CASE_BODY('x'))).statusCode,
      (await post(`/skills/${id}/eval-cases/import`, importBody([caseFile('x')]))).statusCode,
      (await post(`/skills/${id}/eval-cases/import/preview`, importBody([caseFile('x')]))).statusCode,
      (await get(`/skills/${id}/eval-cases/export`)).statusCode,
      (await post(`/skills/${id}/eval-runs`, { host_agent_id: host.id })).statusCode,
      (await get(`/skills/${id}/eval-overview`)).statusCode,
    ];
    // Every route treats it as missing.
    expect(codes).toEqual([404, 404, 404, 404, 404, 404, 404]);
  });

  it('starts a run with 202, freezes host and skill, scores it, and keeps it after the skill body changes', async () => {
    const skill = await newSkill({ body: 'ORIGINAL BODY' });
    const host = await newAgent();
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('c1'));
    const started = await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: host.id, trials: 1 });
    // 202 with the run id and status running.
    expect(started.statusCode).toBe(202);
    expect(started.json().status).toBe('running');
    await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { body: 'CHANGED BODY' } });
    const run = await waitRun(started.json().run_id);
    // Finished, scored, and the frozen host / skill / prompt survive the edit.
    expect(run.status).toBe('succeeded');
    expect(run.metrics.cases_passed).toBe(1);
    expect(run.system_prompt).toBe('HOST PROMPT');
    expect(run.agent_id).toBe(host.id);
    expect(run.skills).toEqual([{ id: skill.id, name: skill.name, version: 1 }]);
    const [row] = await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, run.id));
    expect(row!.snapshot.skills[0]!.body).toBe('ORIGINAL BODY');
  });

  it('rejects starts: no cases 422, unknown host 404, second start 409 with the running id', async () => {
    const skill = await newSkill();
    const host = await newAgent();
    // No cases yet.
    const none = await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: host.id });
    expect([none.statusCode, none.json().error.code]).toEqual([422, 'no_eval_cases']);
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('c'));
    expect((await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: randomUUID() })).statusCode).toBe(404);
    const running = await insertRunning({ skillId: skill.id, hostAgentId: host.id });
    const dup = await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: host.id });
    // 409 carries the in-flight run id.
    expect([dup.statusCode, dup.json().error.code, dup.json().error.details.run_id]).toEqual([409, 'eval_run_in_progress', running]);
    await finishRun(running);
  });

  it('lets a skill run and an agent run proceed at the same time, in both directions', async () => {
    const skill = await newSkill();
    const host = await newAgent();
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('s'));
    await post(`/agents/${host.id}/eval-cases`, CASE_BODY('a'));

    const agentRunning = await insertRunning({ agentId: host.id });
    const skillStart = await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: host.id });
    // A running agent run does not block a skill run on that host.
    expect(skillStart.statusCode).toBe(202);
    await waitRun(skillStart.json().run_id);
    await finishRun(agentRunning);

    const skillRunning = await insertRunning({ skillId: skill.id, hostAgentId: host.id });
    const agentStart = await post(`/agents/${host.id}/eval-runs`, {});
    // And the other way round.
    expect(agentStart.statusCode).toBe(202);
    await waitRun(agentStart.json().run_id);
    await finishRun(skillRunning);
  });

  it('accepts a disabled skill, an unlinked skill and a disabled host', async () => {
    const skill = await newSkill({ enabled: false });
    const host = await newAgent({ enabled: false });
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('c'));
    const res = await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: host.id });
    // Nothing about enabled/linked state blocks a skill run.
    expect(res.statusCode).toBe(202);
    await waitRun(res.json().run_id);
  });

  it('keeps the run after the host is deleted, flagged host_deleted with the frozen name', async () => {
    const skill = await newSkill();
    const host = await newAgent({ name: `Doomed ${seq++}` });
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('c'));
    const started = (await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: host.id })).json();
    await waitRun(started.run_id);
    expect((await app.inject({ method: 'DELETE', url: `/agents/${host.id}` })).statusCode).toBe(200);
    const o = (await get(`/skills/${skill.id}/eval-overview`)).json();
    // The run remains, with the frozen host name and the deleted flag.
    expect(o.recent_runs).toHaveLength(1);
    expect(o.recent_runs[0]).toMatchObject({ host_deleted: true, id: started.run_id });
    expect(o.recent_runs[0].agent_name).toMatch(/^Doomed/);
    expect(o.latest.id).toBe(started.run_id);
  });

  it('builds the overview: default host is the first linked agent, else the first agent', async () => {
    const skill = await newSkill();
    const empty = (await get(`/skills/${skill.id}/eval-overview`)).json();
    // No runs yet.
    expect(empty).toMatchObject({ dataset_version: 0, latest: null, previous: null, running: null, recent_runs: [] });
    const host = await newAgent({ name: `ZZ linked ${seq++}` });
    await post(`/agents/${host.id}/skills`, { skill_id: skill.id });
    const o = (await get(`/skills/${skill.id}/eval-overview`)).json();
    // The linked agent wins even though it sorts last.
    expect(o.linked_agent_ids).toEqual([host.id]);
    expect(o.default_host_agent_id).toBe(host.id);
  });

  it('keeps skill runs out of every agent-level view and action', async () => {
    const skill = await newSkill();
    const host = await newAgent();
    await post(`/skills/${skill.id}/eval-cases`, CASE_BODY('c'));
    const started = (await post(`/skills/${skill.id}/eval-runs`, { host_agent_id: host.id })).json();
    const run = await waitRun(started.run_id);
    // The detail route serves it, but agent views do not list it.
    expect(run.status).toBe('succeeded');
    const dash = (await get('/eval/dashboard')).json();
    expect(dash.recent_runs.map((r: { id: string }) => r.id)).not.toContain(run.id);
    expect(dash.agents.find((a: { agent_id: string }) => a.agent_id === host.id).latest).toBeNull();
    const agentRuns = (await get(`/agents/${host.id}/eval-runs`)).json();
    expect(agentRuns.runs).toHaveLength(0);
    const other = await insertRunning({ agentId: host.id });
    await finishRun(other);
    expect((await get(`/eval-runs/compare?a=${run.id}&b=${run.id}`)).statusCode).toBe(404);
    expect((await post(`/eval-runs/${run.id}/promote`, { expected_agent_version: 1 })).statusCode).toBe(404);
    const all = (await post('/eval-runs/run-all', {})).json();
    // run-all never starts a run for the skill's host through the skill's cases.
    expect(all.started.every((s: { agent_id: string }) => s.agent_id !== undefined)).toBe(true);
    expect((await db().select().from(t.evalRuns).where(and(eq(t.evalRuns.skillId, skill.id)))).length).toBe(1);
  });

  it('reaps a running skill run on boot', async () => {
    const skill = await newSkill();
    const host = await newAgent();
    const id = await insertRunning({ skillId: skill.id, hostAgentId: host.id });
    const app2 = await build();
    // A fresh app marks the orphan failed/interrupted.
    const [row] = await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, id));
    expect([row!.status, row!.reason]).toEqual(['failed', 'interrupted']);
    await app2.close();
  });

  it('rejects a mixed-owner row at the database', async () => {
    const skill = await newSkill();
    const agent = await newAgent();
    const insert = db().insert(t.evalCases).values({
      workspaceId, ownerKind: 'agent', agentId: agent.id, skillId: skill.id, name: 'mixed', inputDiff: DIFF,
      inputMeta: { title: 't', description: null }, expectedOutput: [],
    });
    // The owner CHECK refuses both ids being set.
    await expect(insert).rejects.toThrow();
  });
});
