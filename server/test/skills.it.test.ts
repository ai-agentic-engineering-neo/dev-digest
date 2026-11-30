/**
 * M2 skills — routes + repository + review-run integration (Testcontainers pg).
 * Covers CRUD/versioning, workspace scoping, import preview over HTTP, the
 * seeded Test Quality Reviewer links, and skills in the run's prompt + trace.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { eq } from 'drizzle-orm';
import type { Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills.it] Docker not available — skipping integration tests.');
}

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DIFF = `diff --git a/src/limit.ts b/src/limit.ts
--- a/src/limit.ts
+++ b/src/limit.ts
@@ -1,2 +1,3 @@
 export function limit(n: number) {
+  if (n > 10) return 10;
   return n;`;

const APPROVE: Review = { verdict: 'approve', summary: 'ok', score: 100, findings: [] };

d('M2 skills (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    await seed(pg.handle.db); // idempotent
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp(llm = new MockLLMProvider('openai', { structured: APPROVE })) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        github: new MockGitHubClient(),
        llm: { openai: llm },
      },
    });
  }

  it('seed: Test Quality Reviewer has its 3 skills linked in order, once', async () => {
    const app = await makeApp();
    const agents = (await app.inject({ method: 'GET', url: '/agents' })).json();
    const tq = agents.find((a: { name: string }) => a.name === 'Test Quality Reviewer');
    expect(tq).toBeTruthy();
    const links = (await app.inject({ method: 'GET', url: `/agents/${tq.id}/skills` })).json();
    const skills = (await app.inject({ method: 'GET', url: '/skills' })).json();
    const nameOf = (id: string) => skills.find((s: { id: string }) => s.id === id)?.name;
    expect(links.map((l: { skill_id: string }) => nameOf(l.skill_id))).toEqual([
      'test-branch-coverage',
      'test-edge-cases',
      'test-mocking-discipline',
    ]);
    expect(skills.filter((s: { name: string }) => s.name === 'test-edge-cases')).toHaveLength(1);
    await app.close();
  });

  it('CRUD + versioning: content edit bumps version and snapshots; toggle does not', async () => {
    const app = await makeApp();
    const created = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'api-contract', description: 'Use when routes change.', type: 'rubric', body: '# v1' },
    });
    expect(created.statusCode).toBe(201);
    const skill = created.json();
    expect(skill).toMatchObject({ version: 1, enabled: true, source: 'manual' });

    const edited = (
      await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { body: '# v2' } })
    ).json();
    expect(edited.version).toBe(2);
    const toggled = (
      await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { enabled: false } })
    ).json();
    expect(toggled).toMatchObject({ version: 2, enabled: false });

    const versions = (await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions` })).json();
    expect(versions.map((v: { version: number; body: string }) => [v.version, v.body])).toEqual([
      [2, '# v2'],
      [1, '# v1'],
    ]);

    expect((await app.inject({ method: 'POST', url: '/skills', payload: { name: '' } })).statusCode).toBe(422);
    expect((await app.inject({ method: 'DELETE', url: `/skills/${skill.id}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/skills/${skill.id}` })).statusCode).toBe(404);
    await app.close();
  });

  it("is workspace-scoped: another workspace's skill is a 404", async () => {
    const app = await makeApp();
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: other!.id, name: 'x', description: 'x', type: 'custom', source: 'manual', body: 'x' })
      .returning();
    expect((await app.inject({ method: 'GET', url: `/skills/${foreign!.id}` })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'PUT', url: `/skills/${foreign!.id}`, payload: { body: 'pwn' } })).statusCode,
    ).toBe(404);
    await app.close();
  });

  it('import preview parses a zip over HTTP and persists nothing; bad archive → 422', async () => {
    const app = await makeApp();
    const before = await pg.handle.db.select().from(t.skills);
    const zip = zipSync({
      'flaky/SKILL.md': strToU8('---\nname: flaky\ndescription: Use on tests.\n---\n# Flaky\nbody'),
      'flaky/references/r.md': strToU8('ref'),
      'flaky/scripts/run.sh': strToU8('#!/bin/sh\necho hi'),
    });
    const res = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: { filename: 'flaky.zip', content_base64: Buffer.from(zip).toString('base64') },
    });
    expect(res.statusCode).toBe(200);
    const preview = res.json();
    expect(preview).toMatchObject({ name: 'flaky', source_kind: 'archive' });
    expect(preview.files.find((f: { path: string }) => f.path === 'flaky/scripts/run.sh').status).toBe('skipped');
    expect(await pg.handle.db.select().from(t.skills)).toHaveLength(before.length);

    const bad = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: { filename: 'x.zip', content_base64: Buffer.from(zipSync({ 'a.txt': strToU8('a') })).toString('base64') },
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.code).toBe('skill_import_invalid');

    // A confirmed import is a plain create, saved disabled.
    const saved = (
      await app.inject({
        method: 'POST',
        url: '/skills',
        payload: { name: preview.name, description: preview.description, type: preview.type, body: preview.body, source: 'imported_file' },
      })
    ).json();
    expect(saved).toMatchObject({ source: 'imported_file', enabled: false });
    await app.close();
  });

  it('review run: enabled linked skills reach the prompt + trace in order; disabled ones do not', async () => {
    const llm = new MockLLMProvider('openai', { structured: APPROVE });
    const app = await makeApp(llm);
    const db = pg.handle.db;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'skills-run', fullName: 'acme/skills-run' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId, repoId: repo!.id, number: 7, title: 'Clamp limit', author: 'a', branch: 'b',
        base: 'main', headSha: 'abc', additions: 1, deletions: 0, filesCount: 1, status: 'needs_review',
      })
      .returning();
    await db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/limit.ts', additions: 1, deletions: 0, patch: DIFF });

    const mk = async (name: string, enabled: boolean) =>
      (
        await app.inject({
          method: 'POST',
          url: '/skills',
          payload: { name, description: `Use for ${name}.`, type: 'rubric', body: `BODY-${name}`, enabled },
        })
      ).json();
    const second = await mk('run-second', true);
    const off = await mk('run-off', false);
    const first = await mk('run-first', true);
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Skills Run', provider: 'openai', model: 'gpt-4.1', system_prompt: 'review tests' },
      })
    ).json();
    await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/skills`,
      payload: { skill_ids: [first.id, off.id, second.id] },
    });

    const res = await app.inject({ method: 'POST', url: `/pulls/${pr!.id}/review`, payload: { agentId: agent.id } });
    expect(res.statusCode).toBe(200);
    const runId = res.json().runs[0].run_id;
    await waitForPrRuns(db, pr!.id, { expected: 1 });

    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    const pa = trace.prompt_assembly;
    expect(pa.skill_names).toEqual(['run-first', 'run-second']);
    expect(pa.skill_ids).toEqual([first.id, second.id]);
    expect(pa.skills_tokens).toBeGreaterThan(0);
    expect(pa.skills.indexOf('BODY-run-first')).toBeLessThan(pa.skills.indexOf('BODY-run-second'));
    expect(pa.user).not.toContain('BODY-run-off');
    expect(trace.log.some((l: { msg: string }) => /Loaded 2 skill\(s\) \(\d[\d,]* tokens\): run-first, run-second/.test(l.msg))).toBe(true);

    // The model really received the skills block.
    const call = llm.calls.find((c) => c.method === 'completeStructured' && (c.req as { schemaName?: string }).schemaName === 'Review')!;
    expect(JSON.stringify(call.req)).toContain('BODY-run-first');

    const [run] = await db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    expect(run!.status).toBe('done');

    // Stats: the linking agent, the run that used the skill; the disabled skill has none.
    const stats = (await app.inject({ method: 'GET', url: `/skills/${first.id}/stats` })).json();
    expect(stats.prompt_block).toContain('### run-first');
    expect(stats.tokens).toBeGreaterThan(0);
    expect(stats.agents).toEqual([
      expect.objectContaining({ agent_id: agent.id, agent_name: 'Skills Run', order: 0 }),
    ]);
    expect(stats.runs_total).toBe(1);
    expect(stats.recent_runs[0]).toMatchObject({ run_id: runId, pr_number: 7, agent_name: 'Skills Run', status: 'done' });
    expect(stats.recent_runs[0].skills_tokens).toBe(pa.skills_tokens);
    const offStats = (await app.inject({ method: 'GET', url: `/skills/${off.id}/stats` })).json();
    expect(offStats.runs_total).toBe(0);
    expect(offStats.agents).toHaveLength(1);
    await app.close();
  });
});
