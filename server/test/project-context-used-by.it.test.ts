import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

/** M5 project context page: which agents use each listed document (server AC-1..AC-8). */
d('GET /repos/:id/context used_by', () => {
  let pg: PgFixture;
  let tmp: string;
  let wsId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    wsId = ws!.id;
    tmp = await mkdtemp(join(tmpdir(), 'dd-ctx-used-'));
    await mkdir(join(tmp, 'docs'), { recursive: true });
    await writeFile(join(tmp, 'docs', 'a.md'), '# Doc A');
    await writeFile(join(tmp, 'docs', 'b.md'), '# Doc B');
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

  async function repo(clonePath: string | null = tmp) {
    const n = `r${++seq}`;
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: wsId, owner: 'acme', name: n, fullName: `acme/${n}`, clonePath })
      .returning();
    return r!.id;
  }

  async function agent(name: string, workspaceId = wsId) {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'p' })
      .returning();
    return a!.id;
  }

  async function skill(name: string, enabled = true) {
    const [s] = await pg.handle.db
      .insert(t.skills)
      .values({
        workspaceId: wsId,
        name: `${name}-${++seq}`,
        description: 'd',
        type: 'custom',
        source: 'manual',
        body: 'b',
        enabled,
      })
      .returning();
    return s!.id;
  }

  const attach = (agentId: string, repoId: string, path: string) =>
    pg.handle.db.insert(t.agentContextDocs).values({ agentId, repoId, path });
  const skillAttach = (skillId: string, repoId: string, path: string) =>
    pg.handle.db.insert(t.skillContextDocs).values({ skillId, repoId, path });
  const link = (agentId: string, skillId: string, enabled = true) =>
    pg.handle.db.insert(t.agentSkills).values({ agentId, skillId, enabled });

  async function docs(repoId: string) {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    await app.close();
    const byPath: Record<string, { used_by: { id: string; name: string }[]; used_by_count: number }> = {};
    for (const doc of body.documents) byPath[doc.path] = doc;
    return byPath;
  }

  it('reports a direct attachment with id, name and count', async () => {
    const r = await repo();
    const a = await agent('Direct');
    await attach(a, r, 'docs/a.md');
    const out = await docs(r);
    expect(out['docs/a.md']!.used_by).toEqual([{ id: a, name: 'Direct' }]);
    expect(out['docs/a.md']!.used_by_count).toBe(1);
    expect(out['docs/b.md']).toMatchObject({ used_by: [], used_by_count: 0 });
  });

  it('counts an agent inheriting through an enabled skill link', async () => {
    const r = await repo();
    const a = await agent('Inheritor');
    const s = await skill('inherit');
    await link(a, s);
    await skillAttach(s, r, 'docs/a.md');
    const out = await docs(r);
    expect(out['docs/a.md']!.used_by).toEqual([{ id: a, name: 'Inheritor' }]);
    expect(out['docs/a.md']!.used_by_count).toBe(1);
  });

  it('counts an agent once for a direct attachment plus two skills', async () => {
    const r = await repo();
    const a = await agent('Once');
    const s1 = await skill('one');
    const s2 = await skill('two');
    await attach(a, r, 'docs/a.md');
    await link(a, s1);
    await link(a, s2);
    await skillAttach(s1, r, 'docs/a.md');
    await skillAttach(s2, r, 'docs/a.md');
    const out = await docs(r);
    expect(out['docs/a.md']!.used_by).toEqual([{ id: a, name: 'Once' }]);
    expect(out['docs/a.md']!.used_by_count).toBe(1);
  });

  it('ignores a disabled skill link', async () => {
    const r = await repo();
    const a = await agent('DisabledLink');
    const s = await skill('off-link');
    await link(a, s, false);
    await skillAttach(s, r, 'docs/a.md');
    const out = await docs(r);
    expect(out['docs/a.md']).toMatchObject({ used_by: [], used_by_count: 0 });
  });

  it('ignores a disabled skill even with an enabled link', async () => {
    const r = await repo();
    const a = await agent('DisabledSkill');
    const s = await skill('off-skill', false);
    await link(a, s, true);
    await skillAttach(s, r, 'docs/a.md');
    const out = await docs(r);
    expect(out['docs/a.md']).toMatchObject({ used_by: [], used_by_count: 0 });
  });

  it('ignores an attachment for another repository', async () => {
    const r = await repo();
    const other = await repo();
    const a = await agent('Elsewhere');
    await attach(a, other, 'docs/a.md');
    const out = await docs(r);
    expect(out['docs/a.md']).toMatchObject({ used_by: [], used_by_count: 0 });
  });

  it('ignores an agent of another workspace', async () => {
    const r = await repo();
    const [ws2] = await pg.handle.db.insert(t.workspaces).values({ name: 'other-ws' }).returning();
    const foreign = await agent('Foreign', ws2!.id);
    await attach(foreign, r, 'docs/a.md');
    const out = await docs(r);
    expect(out['docs/a.md']).toMatchObject({ used_by: [], used_by_count: 0 });
  });

  it('sorts agents by name ignoring case', async () => {
    const r = await repo();
    const z = await agent('zeta');
    const a = await agent('Alpha');
    await attach(z, r, 'docs/a.md');
    await attach(a, r, 'docs/a.md');
    const out = await docs(r);
    expect(out['docs/a.md']!.used_by.map((x) => x.name)).toEqual(['Alpha', 'zeta']);
  });

  it('no clone: body unchanged', async () => {
    const r = await repo(null);
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/repos/${r}/context` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ documents: [], reason: 'no_clone' });
    await app.close();
  });
});
