import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildZip } from './helpers/zip.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder, MockGitClient, MockLLMProvider, MockSecretsProvider } from '../src/adapters/mocks.js';
import type { Review } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills] Docker not available — skipping integration tests.');
}

const DIFF = `diff --git a/src/fees.ts b/src/fees.ts
--- a/src/fees.ts
+++ b/src/fees.ts
@@ -1,2 +1,3 @@
 export const a = 1;
+export const fee = (x: number) => (x > 100 ? x * 0.02 : 0);
 export const b = 2;`;

const REVIEW: Review = { verdict: 'approve', summary: 'ok', score: 90, findings: [] };

/**
 * M3 skills, DB-backed: CRUD + versions, the import preview writes nothing,
 * agent links are workspace-checked and bump the agent version, and a run's
 * prompt gets only enabled skills, in link order, with token accounting.
 */
d('skills (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let llm: MockLLMProvider;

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
    llm = new MockLLMProvider('openai', { structured: REVIEW });
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        // No real keys: the M3 intent step must not call OpenRouter/GitHub with a developer's stored keys.
        secrets: new MockSecretsProvider({}),
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: llm },
      },
    });
  }

  const skillBody = (name: string, extra: Record<string, unknown> = {}) => ({
    name,
    description: `When reviewing tests, apply ${name}.`,
    type: 'rubric',
    body: `Rule body of ${name}.`,
    ...extra,
  });

  it('CRUD + versions: a body edit creates a version, metadata does not', async () => {
    const app = await makeApp();
    const created = await app.inject({ method: 'POST', url: '/skills', payload: skillBody('crud-skill') });
    expect(created.statusCode).toBe(201);
    const skill = created.json();
    expect(skill).toMatchObject({ name: 'crud-skill', source: 'manual', enabled: true, version: 1, agent_count: 0 });

    const dup = await app.inject({ method: 'POST', url: '/skills', payload: skillBody('CRUD-Skill') });
    expect(dup.statusCode).toBe(422);

    const meta = await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { enabled: false, type: 'custom' } });
    expect(meta.json()).toMatchObject({ version: 1, enabled: false, type: 'custom' });

    const body = await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { body: 'New body.' } });
    expect(body.json()).toMatchObject({ version: 2, body: 'New body.' });

    const versions = (await app.inject({ method: 'GET', url: `/skills/${skill.id}/versions` })).json();
    expect(versions.map((v: { version: number; body: string }) => [v.version, v.body])).toEqual([
      [2, 'New body.'],
      [1, 'Rule body of crud-skill.'],
    ]);

    const list = (await app.inject({ method: 'GET', url: '/skills' })).json();
    expect(list.find((s: { id: string }) => s.id === skill.id)).toMatchObject({ version: 2, agent_count: 0 });

    const imported = (
      await app.inject({ method: 'POST', url: '/skills', payload: skillBody('imported-one', { source: 'imported_file' }) })
    ).json();
    expect(imported).toMatchObject({ source: 'imported_file', enabled: false });

    expect((await app.inject({ method: 'DELETE', url: `/skills/${skill.id}` })).json()).toEqual({ ok: true });
    expect((await app.inject({ method: 'GET', url: `/skills/${skill.id}` })).statusCode).toBe(404);
    await app.close();
  });

  it('import preview parses an archive and writes nothing', async () => {
    const app = await makeApp();
    const before = (await pg.handle.db.select().from(t.skills)).length;
    const zip = buildZip([
      { path: 'flaky/SKILL.md', content: '---\nname: flaky-preview\ndescription: Flag flaky tests.\ntype: custom\n---\nBody' },
      { path: 'flaky/scripts/check.sh', content: '#!/bin/sh\necho hi' },
    ]);
    const res = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: { filename: 'flaky.skill', content_base64: zip.toString('base64') },
    });
    expect(res.statusCode).toBe(200);
    const preview = res.json();
    expect(preview.draft).toMatchObject({ name: 'flaky-preview', type: 'custom' });
    expect(preview.files).toContainEqual({ path: 'flaky/scripts/check.sh', size: expect.any(Number), status: 'skipped', reason: 'executable' });
    expect((await pg.handle.db.select().from(t.skills)).length).toBe(before);

    const bad = await app.inject({
      method: 'POST',
      url: '/skills/import/preview',
      payload: { filename: 'x.zip', content_base64: Buffer.from('not a zip').toString('base64') },
    });
    expect(bad.statusCode).toBe(422);
    await app.close();
  });

  it('agent links: foreign skill → 422, a changed set bumps the agent version, same set does not', async () => {
    const app = await makeApp();
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Linker', provider: 'openai', model: 'gpt-4.1', system_prompt: 'p' },
      })
    ).json();
    const a = (await app.inject({ method: 'POST', url: '/skills', payload: skillBody('link-a') })).json();
    const b = (await app.inject({ method: 'POST', url: '/skills', payload: skillBody('link-b') })).json();

    // A skill from another workspace.
    const [otherWs] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: otherWs!.id, name: 'foreign', description: 'd', type: 'custom', source: 'manual', body: 'b' })
      .returning();
    const rejected = await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/skills`,
      payload: { skill_ids: [a.id, foreign!.id] },
    });
    expect(rejected.statusCode).toBe(422);
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}/skills` })).json()).toEqual([]);

    const set = await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [b.id, a.id] } });
    expect(set.statusCode).toBe(200);
    expect(set.json().map((s: { name: string; order: number }) => [s.name, s.order])).toEqual([
      ['link-b', 0],
      ['link-a', 1],
    ]);
    expect(set.json()[0]).toMatchObject({ agent_id: agent.id, type: 'rubric', enabled: true, version: 1 });

    const v2 = (await app.inject({ method: 'GET', url: `/agents/${agent.id}` })).json();
    expect(v2).toMatchObject({ version: 2, skill_count: 2 });
    const versions = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/versions` })).json();
    expect(versions[0].config.skills).toEqual([b.id, a.id]);

    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [b.id, a.id] } });
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}` })).json().version).toBe(2);

    const linkOne = await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_id: a.id, order: 0 } });
    expect(linkOne.json().map((s: { name: string }) => s.name)).toEqual(['link-a', 'link-b']);
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}` })).json().version).toBe(3);

    const list = (await app.inject({ method: 'GET', url: '/agents' })).json();
    expect(list.find((x: { id: string }) => x.id === agent.id).skill_count).toBe(2);
    const skills = (await app.inject({ method: 'GET', url: '/skills' })).json();
    expect(skills.find((s: { id: string }) => s.id === a.id).agent_count).toBe(1);
    await app.close();
  });

  it('a run gets only enabled skills, in order, in the system message, with tokens in the trace', async () => {
    const app = await makeApp();
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'skills-run', fullName: 'acme/skills-run' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 485,
        title: 'Add fees',
        author: 'dev',
        branch: 'feat/fees',
        base: 'main',
        headSha: 'abc123',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/fees.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -1,2 +1,3 @@\n export const a = 1;\n+export const fee = (x: number) => (x > 100 ? x * 0.02 : 0);\n export const b = 2;',
    });

    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Skilled', provider: 'openai', model: 'gpt-4.1', system_prompt: 'AGENT PROMPT' },
      })
    ).json();
    const first = (await app.inject({ method: 'POST', url: '/skills', payload: skillBody('run-first') })).json();
    const off = (await app.inject({ method: 'POST', url: '/skills', payload: skillBody('run-off', { enabled: false }) })).json();
    const second = (await app.inject({ method: 'POST', url: '/skills', payload: skillBody('run-second') })).json();
    await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/skills`,
      payload: { skill_ids: [second.id, off.id, first.id] },
    });

    const res = await app.inject({ method: 'POST', url: `/pulls/${pr!.id}/review`, payload: { agentId: agent.id } });
    expect(res.statusCode).toBe(200);
    const runId = res.json().runs[0].run_id;
    await waitForPrRuns(pg.handle.db, pr!.id, { expected: 1 });

    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    expect(run!.status).toBe('done');

    const call = llm.calls.find((c) => c.method === 'completeStructured');
    const messages = (call!.req as { messages: Array<{ role: string; content: string }> }).messages;
    const system = messages.find((m) => m.role === 'system')!.content;
    const user = messages.find((m) => m.role === 'user')!.content;
    const iPrompt = system.indexOf('AGENT PROMPT');
    const iSecond = system.indexOf('### run-second');
    const iFirst = system.indexOf('### run-first');
    expect(iPrompt).toBeGreaterThanOrEqual(0);
    expect(iSecond).toBeGreaterThan(iPrompt);
    expect(iFirst).toBeGreaterThan(iSecond);
    expect(system).not.toContain('run-off');
    expect(user).not.toContain('run-first');

    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    const pa = trace.prompt_assembly;
    expect(pa.skills).toContain('### run-second');
    expect(pa.system).not.toContain('### run-second');
    expect(pa.skills_tokens).toBeGreaterThan(0);
    expect(pa.skills_used.map((s: { name: string }) => s.name)).toEqual(['run-second', 'run-first']);
    expect(pa.skills_used.every((s: { tokens: number; version: number }) => s.tokens > 0 && s.version === 1)).toBe(true);
    const log = trace.log.map((e: { msg: string }) => e.msg).join('\n');
    expect(log).toMatch(/Skills: 3 linked, 2 enabled → \d+ tokens \[run-second, run-first\]/);
    expect(log).toContain('Skill "run-off" skipped: disabled globally');
    await app.close();
  });
});
