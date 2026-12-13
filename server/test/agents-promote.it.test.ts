import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[agents-promote] Docker not available — skipping integration tests.');
}

d('POST /agents/:id/versions/:version/promote', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  }

  async function agentAtV3(app: Awaited<ReturnType<typeof makeApp>>) {
    const created = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: `Promote ${Math.random()}`, provider: 'openai', model: 'gpt-4o-mini', system_prompt: 'v1 prompt' },
    });
    const id = created.json().id as string;
    for (const p of ['v2 prompt', 'v3 prompt']) {
      await app.inject({ method: 'PUT', url: `/agents/${id}`, payload: { system_prompt: p } });
    }
    return id;
  }

  it('AC-39 promotes v1 as a new v4 carrying v1 config', async () => {
    const app = await makeApp();
    const id = await agentAtV3(app);
    const res = await app.inject({ method: 'POST', url: `/agents/${id}/versions/1/promote` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ version: 4, system_prompt: 'v1 prompt' });
    const versions = await app.inject({ method: 'GET', url: `/agents/${id}/versions` });
    expect(versions.json().map((v: { version: number }) => v.version)).toEqual([4, 3, 2, 1]);
    expect(versions.json()[0].config.system_prompt).toBe('v1 prompt');
  });

  it('AC-40 promoting the current version is 409 version_already_active', async () => {
    const app = await makeApp();
    const id = await agentAtV3(app);
    const res = await app.inject({ method: 'POST', url: `/agents/${id}/versions/3/promote` });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('version_already_active');
  });

  it('unknown version is 404', async () => {
    const app = await makeApp();
    const id = await agentAtV3(app);
    const res = await app.inject({ method: 'POST', url: `/agents/${id}/versions/99/promote` });
    expect(res.statusCode).toBe(404);
  });

  it('AC-41 leaves eval cases and runs unchanged', async () => {
    const app = await makeApp();
    const id = await agentAtV3(app);
    const db = pg.handle.db;
    const [ws] = await db.select({ id: t.workspaces.id }).from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    await db.insert(t.evalCases).values({ workspaceId: ws!.id, ownerKind: 'agent', ownerId: id, name: 'c1' });
    await db.insert(t.evalRuns).values({
      workspaceId: ws!.id,
      agentId: id,
      scope: 'suite',
      status: 'done',
      provider: 'openai',
      model: 'gpt-4o-mini',
      agentVersion: 3,
      datasetVersion: 'abcd1234',
      configSnapshot: {},
      caseCount: 1,
    });
    const snapshot = async () => ({
      cases: await db.select().from(t.evalCases).where(eq(t.evalCases.ownerId, id)),
      runs: await db.select().from(t.evalRuns).where(eq(t.evalRuns.agentId, id)),
    });
    const before = await snapshot();
    const res = await app.inject({ method: 'POST', url: `/agents/${id}/versions/1/promote` });
    expect(res.statusCode).toBe(200);
    expect(await snapshot()).toEqual(before);
  });
});
