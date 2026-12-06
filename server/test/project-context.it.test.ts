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

/** M5 project context routes: list and file preview against a temp clone. */
d('GET /repos/:id/context', () => {
  let pg: PgFixture;
  let tmp: string;
  let noCloneId: string;
  let clonedId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces);
    tmp = await mkdtemp(join(tmpdir(), 'dd-ctx-it-'));
    await mkdir(join(tmp, 'docs'), { recursive: true });
    await writeFile(join(tmp, 'docs', 'a.md'), '# Doc A\nhello');
    await writeFile(join(tmp, 'other.md'), '# not listed');
    const [r1] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'noclone', fullName: 'acme/noclone' })
      .returning();
    const [r2] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'cloned', fullName: 'acme/cloned', clonePath: tmp })
      .returning();
    noCloneId = r1!.id;
    clonedId = r2!.id;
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

  it('answers no_clone with an empty list for a repo without a clone', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/repos/${noCloneId}/context` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ documents: [], reason: 'no_clone' });
    await app.close();
  });

  it('lists a document of the clone and serves its content', async () => {
    const app = await makeApp();
    const list = await app.inject({ method: 'GET', url: `/repos/${clonedId}/context` });
    expect(list.statusCode).toBe(200);
    expect(list.json().documents).toEqual([
      { path: 'docs/a.md', type: 'doc', title: 'Doc A', size_bytes: 13, tokens: 4, used_by: [], used_by_count: 0 },
    ]);
    const file = await app.inject({ method: 'GET', url: `/repos/${clonedId}/context/file?path=docs/a.md` });
    expect(file.statusCode).toBe(200);
    expect(file.json()).toEqual({ path: 'docs/a.md', content: '# Doc A\nhello' });
    await app.close();
  });

  it('404s for a traversal path, an unlisted document and an unknown repo', async () => {
    const app = await makeApp();
    for (const p of ['../../etc/passwd', 'other.md']) {
      const res = await app.inject({
        method: 'GET',
        url: `/repos/${clonedId}/context/file?path=${encodeURIComponent(p)}`,
      });
      expect(res.statusCode).toBe(404);
    }
    const unknown = await app.inject({
      method: 'GET',
      url: '/repos/00000000-0000-4000-8000-000000000000/context',
    });
    expect(unknown.statusCode).toBe(404);
    await app.close();
  });
});
