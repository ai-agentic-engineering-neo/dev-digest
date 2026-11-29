import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import { DrizzleUnitOfWork } from '../src/db/tx.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[agents-atomic] Docker not available — skipping integration tests.');
}

/**
 * Onion rule OA-A3: multi-write use cases run in one UnitOfWork. These tests
 * force a failure half-way and assert nothing was half-applied.
 */
d('agents unit of work', () => {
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

  async function createSkill(name: string): Promise<string> {
    const [ws] = await pg.handle.db.select({ id: t.workspaces.id }).from(t.workspaces).limit(1);
    const [skill] = await pg.handle.db
      .insert(t.skills)
      .values({
        workspaceId: ws!.id,
        name,
        description: 'test skill',
        type: 'custom',
        source: 'manual',
        body: 'Check things.',
      })
      .returning({ id: t.skills.id });
    return skill!.id;
  }

  it('POST /agents/:id/skills rolls back the delete when the insert fails', async () => {
    const app = await makeApp();
    const created = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: 'Atomic Agent', provider: 'openai', model: 'gpt-4o-mini', system_prompt: 'x' },
    });
    expect(created.statusCode).toBe(201);
    const agentId = created.json().id as string;

    const keep = await createSkill('keep-me');
    const ok = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [keep] },
    });
    expect(ok.statusCode).toBe(200);

    // Second id does not exist → FK violation on the insert, AFTER the delete ran.
    const bad = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [keep, randomUUID()] },
    });
    expect(bad.statusCode).toBeGreaterThanOrEqual(400);

    const links = await pg.handle.db
      .select()
      .from(t.agentSkills)
      .where(eq(t.agentSkills.agentId, agentId));
    expect(links.map((l) => l.skillId)).toEqual([keep]);
    await app.close();
  });

  it('DrizzleUnitOfWork commits on success and rolls back on throw', async () => {
    const uow = new DrizzleUnitOfWork(pg.handle.db);
    const [ws] = await pg.handle.db.select({ id: t.workspaces.id }).from(t.workspaces).limit(1);

    const value = await uow.run(async () => 42);
    expect(value).toBe(42);

    const name = `rollback-${randomUUID()}`;
    await expect(
      uow.run(async (tx) => {
        const { executor } = await import('../src/db/tx.js');
        await executor(pg.handle.db, tx)
          .insert(t.skills)
          .values({ workspaceId: ws!.id, name, description: 'd', type: 'custom', source: 'manual', body: 'b' });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    const rows = await pg.handle.db.select().from(t.skills).where(eq(t.skills.name, name));
    expect(rows).toHaveLength(0);
  });
});
