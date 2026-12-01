import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills] Docker not available — skipping integration tests.');
}

const REVIEW: Review = { verdict: 'approve', summary: 'ok', score: 100, findings: [] };
const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,2 +10,3 @@
   port: 3000,
+  retries: 3,
   redisUrl: x,`;

d('skills (Testcontainers pg)', () => {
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

  function makeApp() {
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        github: new MockGitHubClient(),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
      },
    });
  }
  type App = Awaited<ReturnType<typeof makeApp>>;

  const createSkill = async (app: App, name: string, extra: object = {}) => {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name, description: `Use when ${name}`, type: 'rubric', body: `rule ${name}`, ...extra },
    });
    expect(res.statusCode).toBe(201);
    return res.json();
  };

  const createAgent = async (app: App, name: string) =>
    (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'Review.' },
      })
    ).json();

  const setSkills = (app: App, agentId: string, skills: { skill_id: string; enabled: boolean }[]) =>
    app.inject({ method: 'POST', url: `/agents/${agentId}/skills`, payload: { skills } });

  const versionsOf = async (skillId: string) =>
    (await pg.handle.db.select().from(t.skillVersions).where(eq(t.skillVersions.skillId, skillId)))
      .map((v) => v.version)
      .sort();

  it('seeds the Test Quality Reviewer with its skills in order, idempotently', async () => {
    await seed(pg.handle.db);
    const app = await makeApp();
    const agents = (await app.inject({ method: 'GET', url: '/agents' })).json();
    const matches = agents.filter((a: { name: string }) => a.name === 'Test Quality Reviewer');
    expect(matches).toHaveLength(1);
    expect(matches[0].skill_count).toBe(3);

    const links = (await app.inject({ method: 'GET', url: `/agents/${matches[0].id}/skills` })).json();
    const skills = (await app.inject({ method: 'GET', url: '/skills' })).json();
    const names = links.map(
      (l: { skill_id: string }) => skills.find((s: { id: string }) => s.id === l.skill_id).name,
    );
    expect(names).toEqual(['branch-coverage-gaps', 'corner-cases', 'over-mocking']);
    await app.close();
  });

  it('CRUD; only a body change bumps the version and snapshots it', async () => {
    const app = await makeApp();
    const skill = await createSkill(app, 'crud', { source: 'imported_file' });
    expect(skill).toMatchObject({ version: 1, enabled: true, source: 'imported_file' });

    const put = (payload: object) =>
      app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload });
    expect((await put({ name: 'renamed', enabled: false })).json().version).toBe(1);
    expect((await put({ body: 'rule v2' })).json()).toMatchObject({ version: 2, body: 'rule v2' });
    expect((await put({ body: 'rule v2' })).json().version).toBe(2);
    expect(await versionsOf(skill.id)).toEqual([1, 2]);
    const history = (await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions` })).json();
    expect(history.map((v: { version: number; body: string }) => [v.version, v.body])).toEqual([
      [2, 'rule v2'],
      [1, 'rule crud'],
    ]);

    expect((await put({ body: '' })).statusCode).toBe(422);
    expect((await put({ name: 'x'.repeat(101) })).statusCode).toBe(422);
    const bad = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'n', description: 'd', type: 'rubric', body: 'b', source: 'community' },
    });
    expect(bad.statusCode).toBe(422);

    expect((await app.inject({ method: 'DELETE', url: `/skills/${skill.id}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/skills/${skill.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions` })).statusCode).toBe(404);
    await app.close();
  });

  it('rejects a foreign or duplicated skill_id and keeps the existing links', async () => {
    const app = await makeApp();
    const [otherWs] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.skills)
      .values({
        workspaceId: otherWs!.id,
        name: 'foreign',
        description: 'd',
        type: 'custom',
        source: 'manual',
        body: 'secret',
      })
      .returning();
    // Not visible through the API either.
    expect((await app.inject({ method: 'GET', url: `/skills/${foreign!.id}` })).statusCode).toBe(404);

    const agent = await createAgent(app, 'Tenant');
    const own = await createSkill(app, 'own');
    const link = { skill_id: own.id, enabled: true };
    expect((await setSkills(app, agent.id, [link])).statusCode).toBe(200);

    for (const skills of [[link, { skill_id: foreign!.id, enabled: true }], [link, link]]) {
      expect((await setSkills(app, agent.id, skills)).statusCode).toBe(422);
    }
    const links = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/skills` })).json();
    expect(links).toEqual([{ agent_id: agent.id, skill_id: own.id, order: 0, enabled: true }]);
    await app.close();
  });

  it('puts only doubly-enabled skills into the prompt, in link order, and counts tokens', async () => {
    const app = await makeApp();
    const agent = await createAgent(app, 'Prompted');
    const second = await createSkill(app, 'second');
    const first = await createSkill(app, 'first');
    const offOnLink = await createSkill(app, 'off-on-link');
    const offGlobally = await createSkill(app, 'off-globally', { enabled: false });
    await setSkills(app, agent.id, [
      { skill_id: first.id, enabled: true },
      { skill_id: offOnLink.id, enabled: false },
      { skill_id: offGlobally.id, enabled: true },
      { skill_id: second.id, enabled: true },
    ]);
    const listed = (await app.inject({ method: 'GET', url: '/agents' })).json();
    expect(listed.find((a: { id: string }) => a.id === agent.id).skill_count).toBe(2);

    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'skills', fullName: 'acme/skills' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 'Retries',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'abc',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
        body: '',
      })
      .returning();

    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${pr!.id}/review`,
      payload: { agentId: agent.id },
    });
    const runId = res.json().runs[0].run_id;
    await waitForPrRuns(pg.handle.db, pr!.id, { expected: 1 });
    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();

    expect(trace.prompt_assembly.skills).toBe('### first\nrule first\n\n### second\nrule second');
    expect(trace.prompt_assembly.user).toContain('## Skills / rules\n### first');
    expect(trace.stats.skills_tokens).toBeGreaterThan(0);
    expect(trace.log.map((l: { msg: string }) => l.msg)).toContain(
      `skills: 2 attached, ${trace.stats.skills_tokens} tokens`,
    );
    await app.close();
  });
});
