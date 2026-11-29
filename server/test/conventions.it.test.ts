import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/index.js';
import * as t from '../src/db/schema.js';
import { DrizzleConventionRepository } from '../src/modules/conventions/infrastructure/drizzle-convention.repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[conventions] Docker not available — skipping integration tests.');
}

const GHOST = '00000000-0000-0000-0000-000000000000';
const FILE = 'export function add(a: number, b: number) {\n  return Number(a) + Number(b);\n}\n';

class FileGit extends MockGitClient {
  override async readFile(_repo?: unknown, path?: string): Promise<string> {
    if (path !== 'src/a.ts') throw new Error('ENOENT');
    return FILE;
  }
}

const ANSWER = {
  conventions: [
    {
      rule: 'Export named functions',
      category: 'exports',
      evidence_path: 'src/a.ts',
      evidence_snippet: 'export function add(a: number, b: number) {',
      confidence: 0.9,
    },
    {
      rule: 'Type every parameter',
      category: 'typing',
      evidence_path: 'src/a.ts',
      evidence_snippet: 'return Number(a) + Number(b);\n}',
      confidence: 0.7,
    },
  ],
};

d('conventions (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let repoId: string;
  let siblingRepoId: string;
  let uncloned: string;
  let foreignRepoId: string;
  let foreignWorkspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    const addRepo = async (workspaceId: string, name: string, clonePath: string | null) => {
      const [row] = await db
        .insert(t.repos)
        .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, clonePath })
        .returning();
      return row!.id;
    };
    workspaceId = ws!.id;
    foreignWorkspaceId = other!.id;
    repoId = await addRepo(ws!.id, 'conv', '/mock/clones/acme/conv');
    siblingRepoId = await addRepo(ws!.id, 'sibling', '/mock/clones/acme/sibling');
    uncloned = await addRepo(ws!.id, 'bare', null);
    foreignRepoId = await addRepo(other!.id, 'foreign', '/mock/clones/acme/foreign');
    const llm = new MockLLMProvider('openai', {
      structuredBySchema: { ConventionExtraction: ANSWER },
    });
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new FileGit(),
        github: new MockGitHubClient(),
        // The registry default provider of the `conventions` feature may be any of these.
        llm: { openai: llm, anthropic: llm, openrouter: llm },
        repoIntel: { getConventionSamples: async () => ['src/a.ts'] } as unknown as RepoIntel,
      },
    });
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const url = (repo: string, tail = '') => `/repos/${repo}/conventions${tail}`;

  it('extracts, decides, previews and creates the skill', async () => {
    const empty = await app.inject({ method: 'GET', url: url(repoId) });
    expect(empty.json()).toEqual({ items: [], scan: null });

    const extracted = await app.inject({ method: 'POST', url: url(repoId, '/extract') });
    expect(extracted.statusCode).toBe(200);
    expect(extracted.json()).toMatchObject({
      dropped: 0,
      scan: { sample_count: 1 },
      items: [
        { rule: 'Export named functions', start_line: 1, end_line: 1, evidence_sha: 'a1b2c3d4' },
        { rule: 'Type every parameter', start_line: 2, end_line: 3 },
      ],
    });
    const [first, second] = extracted.json().items;

    const early = await app.inject({ method: 'GET', url: url(repoId, '/skill-preview') });
    expect(early.statusCode).toBe(409);
    expect(early.json().error.code).toBe('conventions_none_accepted');

    const accepted = await app.inject({
      method: 'PATCH',
      url: url(repoId, `/${first.id}`),
      payload: { status: 'accepted' },
    });
    expect(accepted.json()).toMatchObject({ status: 'accepted', accepted: true });
    await app.inject({
      method: 'PATCH',
      url: url(repoId, `/${second.id}`),
      payload: { status: 'rejected' },
    });
    const bad = await app.inject({ method: 'PATCH', url: url(repoId, `/${first.id}`), payload: {} });
    expect(bad.statusCode).toBe(422);
    const ghost = await app.inject({
      method: 'PATCH',
      url: url(repoId, `/${GHOST}`),
      payload: { status: 'accepted' },
    });
    expect(ghost.json().error.code).toBe('convention_not_found');

    const again = await app.inject({ method: 'POST', url: url(repoId, '/extract') });
    expect(again.json().items.map((c: { id: string }) => c.id)).toEqual([first.id, second.id]);

    const preview = await app.inject({ method: 'GET', url: url(repoId, '/skill-preview') });
    expect(preview.json()).toMatchObject({ name: 'repo-conventions', convention_count: 1 });
    const { name, description, body } = preview.json();
    expect(body).not.toContain('Type every parameter');

    const post = () =>
      app.inject({
        method: 'POST',
        url: url(repoId, '/skill'),
        payload: { name, description, body },
      });
    const created = await post();
    expect(created.statusCode).toBe(201);
    const skill = await app.inject({ method: 'GET', url: `/skills/${created.json().id}` });
    expect(skill.json()).toMatchObject({ type: 'convention', source: 'extracted', enabled: false });
    expect((await post()).json().error.code).toBe('skill_name_taken');
  });

  const insertConvention = async (
    ws: string,
    repo: string,
    status: 'pending' | 'accepted' = 'pending',
  ) => {
    const [row] = await pg.handle.db
      .insert(t.conventions)
      .values({
        workspaceId: ws,
        repoId: repo,
        rule: 'Keep me',
        evidencePath: 'src/a.ts',
        evidenceSnippet: 'export function add(a: number, b: number) {',
        startLine: 1,
        endLine: 1,
        confidence: 0.5,
        status,
        accepted: status === 'accepted',
      })
      .returning();
    return row!;
  };
  const stored = async (id: string) => {
    const [row] = await pg.handle.db.select().from(t.conventions).where(eq(t.conventions.id, id));
    return row;
  };
  const patch = (repo: string, id: string) =>
    app.inject({
      method: 'PATCH',
      url: url(repo, `/${id}`),
      payload: { rule: 'Changed', status: 'rejected' },
    });

  it('hides a repo of another workspace from PATCH, skill preview and skill creation', async () => {
    // Accepted, so that a leak would produce a preview and a skill.
    const foreign = await insertConvention(foreignWorkspaceId, foreignRepoId, 'accepted');
    const skillsBefore = await pg.handle.db.select().from(t.skills);

    const responses = [
      await patch(foreignRepoId, foreign.id),
      await app.inject({ method: 'GET', url: url(foreignRepoId, '/skill-preview') }),
      await app.inject({
        method: 'POST',
        url: url(foreignRepoId, '/skill'),
        payload: { name: 'leaked', description: '', body: 'body' },
      }),
    ];
    for (const res of responses) {
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('not_found');
    }
    expect(await stored(foreign.id)).toEqual(foreign);
    expect(await pg.handle.db.select().from(t.skills)).toEqual(skillsBefore);
  });

  it('answers convention_not_found for an id outside the repo and leaves the row alone', async () => {
    const foreign = await insertConvention(foreignWorkspaceId, foreignRepoId);
    const sibling = await insertConvention(workspaceId, siblingRepoId);

    for (const id of [GHOST, foreign.id, sibling.id]) {
      const res = await patch(repoId, id);
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('convention_not_found');
    }
    expect(await stored(foreign.id)).toEqual(foreign);
    expect(await stored(sibling.id)).toEqual(sibling);
  });

  it('keeps a decision made while a re-scan of the same repo is running', async () => {
    const { db } = pg.handle;
    const pending = await insertConvention(workspaceId, siblingRepoId);
    const waitForLockQueue = (length: number) =>
      vi.waitFor(
        async () => {
          const [row] = await db.execute(
            sql`select count(*)::int as waiting from pg_locks where locktype = 'advisory' and not granted`,
          );
          expect(row?.waiting).toBe(length);
        },
        { timeout: 10_000, interval: 25 },
      );

    // Hold the repo's write lock, queue the PATCH and then the re-scan behind it
    // (Postgres grants it in that order), and let both go.
    let patched!: ReturnType<typeof patch>;
    let rescanned!: ReturnType<typeof patch>;
    await db.transaction(async (tx) => {
      await new DrizzleConventionRepository(tx).lockForWrite(workspaceId, siblingRepoId);
      patched = Promise.resolve(patch(siblingRepoId, pending.id));
      await waitForLockQueue(1);
      rescanned = Promise.resolve(
        app.inject({ method: 'POST', url: url(siblingRepoId, '/extract') }),
      );
      await waitForLockQueue(2);
    });

    expect((await patched).statusCode).toBe(200);
    expect((await rescanned).statusCode).toBe(200);
    expect(await stored(pending.id)).toMatchObject({ rule: 'Changed', status: 'rejected' });
  });

  it('scopes by workspace and reports a missing clone', async () => {
    const foreign = await app.inject({ method: 'GET', url: url(foreignRepoId) });
    expect(foreign.statusCode).toBe(404);
    const bare = await app.inject({ method: 'POST', url: url(uncloned, '/extract') });
    expect(bare.statusCode).toBe(409);
    expect(bare.json().error.code).toBe('repo_not_cloned');
  });
});
