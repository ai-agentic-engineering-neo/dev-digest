import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { eq } from 'drizzle-orm';
import type { Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { SkillRepository } from '../src/modules/skills/repository.js';
import { AgentsRepository } from '../src/modules/agents/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[skills] Docker not available — skipping integration tests.');

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  retries: 3,
   redisUrl: x,`;

const APPROVE: Review = { verdict: 'approve', summary: 'Nothing found.', score: 100, findings: [] };

let seq = 0;
const uniq = (p: string) => `${p}-${++seq}`;

d('M2 skills (Testcontainers pg)', () => {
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

  function makeApp(llm?: MockLLMProvider) {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient({ diff: DIFF }),
        github: new MockGitHubClient(),
        ...(llm ? { llm: { openai: llm } } : {}),
      },
    });
  }

  type App = Awaited<ReturnType<typeof makeApp>>;
  async function createSkill(app: App, over: Record<string, unknown> = {}) {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: {
        name: uniq('skill'),
        description: 'Flag things.',
        type: 'rubric',
        body: 'Body text.',
        ...over,
      },
    });
    expect(res.statusCode).toBe(201);
    return res.json();
  }
  async function createAgent(app: App) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: uniq('Agent'), provider: 'openai', model: 'gpt-4.1', system_prompt: 'Review.' },
    });
    return res.json();
  }

  it('seeds the Test Quality Reviewer agent once (idempotent)', async () => {
    await seed(pg.handle.db);
    const rows = await pg.handle.db
      .select()
      .from(t.agents)
      .where(eq(t.agents.name, 'Test Quality Reviewer'));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.description).toBe(
      'Flags untested branches, missing edge cases, over-mocking and flaky tests.',
    );
  });

  it('skills CRUD + versions over HTTP', async () => {
    const app = await makeApp();
    const skill = await createSkill(app, { name: 'crud-skill' });
    expect(skill).toMatchObject({ name: 'crud-skill', source: 'manual', enabled: true, version: 1, agent_count: 0 });
    expect(typeof skill.created_at).toBe('string');

    const dup = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'crud-skill', description: 'x', type: 'custom', body: 'b' },
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('conflict');

    const bad = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'Bad Name', description: 'x', type: 'custom', body: 'b' },
    });
    expect(bad.statusCode).toBe(422);

    // metadata change: same version; body change: v2 + snapshot
    const meta = await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { enabled: false, type: 'security' } });
    expect(meta.json()).toMatchObject({ version: 1, enabled: false, type: 'security' });
    const v2 = await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { body: 'New body.' } });
    expect(v2.json()).toMatchObject({ version: 2, body: 'New body.' });

    const versions = (await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions` })).json();
    expect(versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    const v1 = (await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions/1` })).json();
    expect(v1).toMatchObject({ skill_id: skill.id, version: 1, body: 'Body text.' });
    expect((await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions/9` })).statusCode).toBe(404);

    const list = (await app.inject({ method: 'GET', url: '/skills' })).json();
    expect(list.some((s: { id: string }) => s.id === skill.id)).toBe(true);

    const del = await app.inject({ method: 'DELETE', url: `/skills/${skill.id}` });
    expect(del.json()).toEqual({ ok: true });
    expect((await app.inject({ method: 'GET', url: `/skills/${skill.id}` })).statusCode).toBe(404);
    await app.close();
  });

  it('imported skills are saved disabled', async () => {
    const app = await makeApp();
    const s = await createSkill(app, { source: 'imported_file', enabled: true });
    expect(s).toMatchObject({ source: 'imported_file', enabled: false });
    await app.close();
  });

  it('POST /skills/import/preview parses a zip (> default 1 MB JSON body is allowed) and persists nothing', async () => {
    const app = await makeApp();
    const before = (await pg.handle.db.select().from(t.skills)).length;
    // Incompressible-ish filler makes the base64 body exceed Fastify's global 1 MB cap.
    const filler = new Uint8Array(900_000).map((_, i) => (i * 2654435761) % 251);
    const zip = zipSync(
      {
        'pkg/SKILL.md': strToU8('---\nname: zipped\ntype: rubric\ndescription: Flag z.\n---\nRules'),
        'pkg/run.sh': strToU8('echo pwned'),
        'pkg/blob.bin': filler,
      },
      { level: 0 },
    );
    const content_base64 = Buffer.from(zip).toString('base64');
    expect(content_base64.length).toBeGreaterThan(1_048_576);
    const res = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: { filename: 'pkg.zip', content_base64 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      name: 'zipped',
      type: 'rubric',
      body: 'Rules',
      source_file: 'pkg/SKILL.md',
      ignored_files: ['pkg/blob.bin', 'pkg/run.sh'],
    });
    expect((await pg.handle.db.select().from(t.skills)).length).toBe(before);

    const unsupported = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: { filename: 'x.exe', content_base64: 'aGk=' },
    });
    expect(unsupported.statusCode).toBe(400);
    expect(unsupported.json().error.code).toBe('skill_import_invalid');
    await app.close();
  });

  it('links: ordered, per-agent enabled, transactional replace, counts on both sides', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    const a = await createSkill(app);
    const b = await createSkill(app);
    const c = await createSkill(app);

    const set = await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/skills`,
      payload: {
        links: [
          { skill_id: c.id, enabled: true },
          { skill_id: a.id, enabled: false },
          { skill_id: c.id, enabled: false }, // duplicate → dropped (first wins)
          { skill_id: b.id },
        ],
      },
    });
    expect(set.statusCode).toBe(200);
    const links = set.json();
    expect(links.map((l: { skill_id: string }) => l.skill_id)).toEqual([c.id, a.id, b.id]);
    expect(links.map((l: { order: number }) => l.order)).toEqual([0, 1, 2]);
    expect(links.map((l: { enabled: boolean }) => l.enabled)).toEqual([true, false, true]);
    expect(links[0].skill).toMatchObject({ id: c.id, name: c.name, type: 'rubric', source: 'manual', enabled: true, version: 1 });

    const got = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/skills` })).json();
    expect(got).toEqual(links);

    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}` })).json().skill_count).toBe(3);
    const listed = (await app.inject({ method: 'GET', url: '/agents' })).json();
    expect(listed.find((x: { id: string }) => x.id === agent.id).skill_count).toBe(3);
    expect((await app.inject({ method: 'GET', url: `/skills/${a.id}` })).json().agent_count).toBe(1);

    // A second agent linking `a` → agent_count 2.
    const agent2 = await createAgent(app);
    await app.inject({ method: 'POST', url: `/agents/${agent2.id}/skills`, payload: { skill_ids: [a.id] } });
    expect((await app.inject({ method: 'GET', url: `/skills/${a.id}` })).json().agent_count).toBe(2);

    // Unknown skill id → 404 and the existing links are untouched.
    const bad = await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/skills`,
      payload: { links: [{ skill_id: '00000000-0000-0000-0000-000000000000', enabled: true }] },
    });
    expect(bad.statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}/skills` })).json()).toHaveLength(3);

    // Empty list unlinks everything.
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { links: [] } });
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}` })).json().skill_count).toBe(0);
    await app.close();
  });

  it('setSkills rolls back the delete when the insert fails', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    const a = await createSkill(app);
    const repo = new AgentsRepository(pg.handle.db);
    await repo.setSkills(agent.id, [{ skillId: a.id, enabled: true }]);
    // FK violation on the insert (unknown skill id) must not leave the agent with no links.
    await expect(
      repo.setSkills(agent.id, [{ skillId: '00000000-0000-0000-0000-000000000000', enabled: true }]),
    ).rejects.toThrow();
    expect((await repo.linkedSkills(agent.id)).map((l) => l.skill.id)).toEqual([a.id]);
    await app.close();
  });

  it('enabledBlocksForAgent returns only link.enabled && skill.enabled, in link order', async () => {
    const app = await makeApp();
    const agent = await createAgent(app);
    const first = await createSkill(app, { body: 'first body' });
    const linkOff = await createSkill(app);
    const skillOff = await createSkill(app, { enabled: false });
    const last = await createSkill(app, { body: 'last body' });
    await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/skills`,
      payload: {
        links: [
          { skill_id: last.id, enabled: true },
          { skill_id: linkOff.id, enabled: false },
          { skill_id: skillOff.id, enabled: true },
          { skill_id: first.id, enabled: true },
        ],
      },
    });
    const blocks = await new SkillRepository(pg.handle.db).enabledBlocksForAgent(agent.id);
    expect(blocks).toEqual([
      { id: last.id, name: last.name, description: 'Flag things.', body: 'last body', version: 1 },
      { id: first.id, name: first.name, description: 'Flag things.', body: 'first body', version: 1 },
    ]);
    await app.close();
  });

  async function setupPr() {
    const name = uniq('repo');
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 7,
        title: 'Retries',
        author: 'dev',
        branch: 'feat/retries',
        base: 'main',
        headSha: 'abc123',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    return pr!;
  }

  it('a review run sends enabled skills to the model and records per-skill tokens in the trace', async () => {
    const llm = new MockLLMProvider('openai', { structured: APPROVE });
    const app = await makeApp(llm);
    const agent = await createAgent(app);
    const on = await createSkill(app, { name: uniq('on-skill'), body: 'Check retries.' });
    const off = await createSkill(app, { name: uniq('off-skill'), enabled: false });
    await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/skills`,
      payload: { skill_ids: [on.id, off.id] },
    });
    const pr = await setupPr();
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    const runId = res.json().runs[0].run_id;
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(run!.status).toBe('done');

    const call = llm.calls.find((c) => c.method === 'completeStructured')!;
    const user = JSON.stringify(call.req);
    expect(user).toContain(`### Skill: ${on.name}`);
    expect(user).not.toContain(off.name);

    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(trace.prompt_assembly.skills).toContain(`### Skill: ${on.name}`);
    expect(trace.prompt_assembly.skills_detail).toEqual([
      { id: on.id, name: on.name, version: 1, tokens: expect.any(Number) },
    ]);
    expect(trace.prompt_assembly.skills_detail[0].tokens).toBeGreaterThan(0);
    expect(trace.prompt_assembly.skills_tokens).toBeGreaterThan(0);
    await app.close();
  });

  it('a review run without enabled skills has no skills section and null skill fields', async () => {
    const llm = new MockLLMProvider('openai', { structured: APPROVE });
    const app = await makeApp(llm);
    const agent = await createAgent(app);
    const pr = await setupPr();
    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    const runId = res.json().runs[0].run_id;
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(trace.prompt_assembly.skills ?? null).toBeNull();
    expect(trace.prompt_assembly.skills_detail ?? null).toBeNull();
    expect(trace.prompt_assembly.skills_tokens ?? null).toBeNull();
    expect(trace.prompt_assembly.user).not.toContain('## Skills / rules');
    await app.close();
  });
});
