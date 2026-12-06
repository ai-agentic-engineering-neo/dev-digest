import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const BAD_PATHS = ['/etc/passwd', 'docs/../x.md', 'docs/a\u0000.md', 'docs/unlisted.md'];

/** M5 project documents attached to skills and agents (server AC-12..15). */
d('context attachments (skills and agents)', () => {
  let pg: PgFixture;
  let tmp: string;
  let repoA: string;
  let repoB: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces);
    tmp = await mkdtemp(join(tmpdir(), 'dd-ctx-att-'));
    await mkdir(join(tmp, 'docs'), { recursive: true });
    await writeFile(join(tmp, 'docs', 'a.md'), '# A');
    await writeFile(join(tmp, 'docs', 'b.md'), '# B');
    const [a] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'ctx-a', fullName: 'acme/ctx-a', clonePath: tmp })
      .returning();
    const [b] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'ctx-b', fullName: 'acme/ctx-b' })
      .returning();
    repoA = a!.id;
    repoB = b!.id;
  });
  afterAll(async () => {
    await pg?.stop();
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  function makeApp() {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  }

  const columns = async (table: string) => {
    const rows = await pg.handle.db.execute(
      sql`select column_name from information_schema.columns where table_name = ${table}`,
    );
    return rows.map((r) => String(r.column_name));
  };

  async function createSkill(app: Awaited<ReturnType<typeof makeApp>>, name: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name, description: 'd', type: 'custom', body: 'Be careful.' },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id as string;
  }

  async function createAgent(app: Awaited<ReturnType<typeof makeApp>>, name: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name, provider: 'openai', model: 'gpt-4o-mini', system_prompt: 'Review.' },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id as string;
  }

  it('skill: stores ordered paths per repository without versioning the skill', async () => {
    const app = await makeApp();
    const id = await createSkill(app, 'ctx-skill');
    const versionsBefore = (await app.inject({ method: 'GET', url: `/skills/${id}/versions` })).json().length;

    const put = await app.inject({
      method: 'PUT',
      url: `/skills/${id}/context?repoId=${repoA}`,
      payload: { paths: ['docs/b.md', 'docs/a.md'] },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toEqual({ repo_id: repoA, paths: ['docs/b.md', 'docs/a.md'] });

    const getA = await app.inject({ method: 'GET', url: `/skills/${id}/context?repoId=${repoA}` });
    expect(getA.json().paths).toEqual(['docs/b.md', 'docs/a.md']);
    const getB = await app.inject({ method: 'GET', url: `/skills/${id}/context?repoId=${repoB}` });
    expect(getB.json().paths).toEqual([]);

    const skill = (await app.inject({ method: 'GET', url: `/skills/${id}` })).json();
    expect(skill.version).toBe(1);
    const versionsAfter = (await app.inject({ method: 'GET', url: `/skills/${id}/versions` })).json().length;
    expect(versionsAfter).toBe(versionsBefore);
    expect(await columns('skill_context_docs')).not.toContain('content');
    await app.close();
  });

  it('skill: refuses unsafe and unlisted paths with 400 invalid_context_path and stores nothing', async () => {
    const app = await makeApp();
    const id = await createSkill(app, 'ctx-skill-bad');
    for (const p of BAD_PATHS) {
      const res = await app.inject({
        method: 'PUT',
        url: `/skills/${id}/context?repoId=${repoA}`,
        payload: { paths: [p] },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error?.code ?? res.json().code).toBe('invalid_context_path');
    }
    const rows = await pg.handle.db.select().from(t.skillContextDocs).where(eq(t.skillContextDocs.skillId, id));
    expect(rows).toEqual([]);
    await app.close();
  });

  it('agent: snapshots documents in a new version, ignores an unchanged list, refuses bad paths', async () => {
    const app = await makeApp();
    const id = await createAgent(app, 'ctx-agent');
    const versions = async () => (await app.inject({ method: 'GET', url: `/agents/${id}/versions` })).json();
    expect(await versions()).toHaveLength(1);

    const payload = { paths: ['docs/a.md', 'docs/b.md'] };
    const put = await app.inject({ method: 'PUT', url: `/agents/${id}/context?repoId=${repoA}`, payload });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toEqual({ repo_id: repoA, paths: payload.paths, inherited: [] });

    const after = await versions();
    expect(after).toHaveLength(2);
    expect(after[0].config.context_docs).toEqual([{ repo_id: repoA, paths: payload.paths }]);

    await app.inject({ method: 'PUT', url: `/agents/${id}/context?repoId=${repoA}`, payload });
    expect(await versions()).toHaveLength(2);

    const getB = await app.inject({ method: 'GET', url: `/agents/${id}/context?repoId=${repoB}` });
    expect(getB.json().paths).toEqual([]);

    for (const p of BAD_PATHS) {
      const res = await app.inject({
        method: 'PUT',
        url: `/agents/${id}/context?repoId=${repoA}`,
        payload: { paths: [p] },
      });
      expect(res.statusCode).toBe(400);
    }
    expect(await versions()).toHaveLength(2);
    expect((await app.inject({ method: 'GET', url: `/agents/${id}/context?repoId=${repoA}` })).json().paths).toEqual(
      payload.paths,
    );
    expect(await columns('agent_context_docs')).not.toContain('content');
    await app.close();
  });

  it('agent: lists documents of enabled skill links as inherited, not those of a disabled link', async () => {
    const app = await makeApp();
    const agentId = await createAgent(app, 'ctx-agent-inherit');
    const skillId = await createSkill(app, 'ctx-skill-inherit');
    await app.inject({
      method: 'PUT',
      url: `/skills/${skillId}/context?repoId=${repoA}`,
      payload: { paths: ['docs/a.md'] },
    });
    const link = (enabled: boolean) =>
      app.inject({
        method: 'POST',
        url: `/agents/${agentId}/skills`,
        payload: { skills: [{ skill_id: skillId, enabled }] },
      });
    const inherited = async () =>
      (await app.inject({ method: 'GET', url: `/agents/${agentId}/context?repoId=${repoA}` })).json().inherited;

    expect((await link(true)).statusCode).toBe(200);
    expect(await inherited()).toEqual([{ path: 'docs/a.md', skill_id: skillId, skill_name: 'ctx-skill-inherit' }]);
    expect((await link(false)).statusCode).toBe(200);
    expect(await inherited()).toEqual([]);
    await app.close();
  });
});
