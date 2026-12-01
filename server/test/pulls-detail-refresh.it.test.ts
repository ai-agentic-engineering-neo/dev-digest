/**
 * GET /pulls/:id refreshes the stored files, commits and PR fields from GitHub in
 * one transaction: a failed write keeps what was stored, and parallel refreshes
 * do not duplicate rows. Needs Postgres (Docker).
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { asc, eq, sql } from 'drizzle-orm';
import type { PrDetail } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

const FRESH: Partial<PrDetail> = {
  title: 'New title',
  branch: 'feat/new',
  head_sha: 'newsha',
  body: 'New body',
  additions: 5,
  deletions: 1,
  files_count: 2,
  files: [
    { path: 'src/new-a.ts', additions: 3, deletions: 1, patch: '@@ -1 +1 @@\n+a' },
    { path: 'src/new-b.ts', additions: 2, deletions: 0, patch: null },
  ],
  commits: [{ sha: 'newsha', message: 'New commit', author: 'a', committed_at: null }],
};

d('GET /pulls/:id refresh', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let repoId: string;
  let number = 0;

  beforeAll(async () => {
    pg = await startPg();
    const { db } = pg.handle;
    await seed(db);
    const [ws] = await db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'refresh', fullName: 'acme/refresh' })
      .returning();
    repoId = repo!.id;
  });

  afterEach(async () => {
    await pg.handle.db.execute(
      sql`alter table pr_commits drop constraint if exists pr_commits_reject`,
    );
  });

  afterAll(async () => {
    await pg?.stop();
  });

  /** A PR with one stored file and one stored commit. */
  async function storedPr(): Promise<string> {
    const { db } = pg.handle;
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: ++number,
        title: 'Old title',
        author: 'a',
        branch: 'feat/old',
        base: 'main',
        headSha: 'oldsha',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'open',
        body: 'Old body',
      })
      .returning();
    await db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/old.ts', additions: 1 });
    await db
      .insert(t.prCommits)
      .values({ prId: pr!.id, sha: 'oldsha', message: 'Old commit', author: 'a' });
    return pr!.id;
  }

  async function stored(prId: string) {
    const { db } = pg.handle;
    const [pr] = await db.select().from(t.pullRequests).where(eq(t.pullRequests.id, prId));
    const files = await db
      .select()
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
    const commits = await db.select().from(t.prCommits).where(eq(t.prCommits.prId, prId));
    return {
      pr: pr!,
      paths: files.map((f) => f.path),
      messages: commits.map((c) => c.message),
    };
  }

  const appWith = (detail: Partial<PrDetail>) =>
    buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        github: new MockGitHubClient({ detail }),
        secrets: new MockSecretsProvider(),
      },
    });

  it('replaces files and commits and updates the PR fields', async () => {
    const prId = await storedPr();
    const app = await appWith(FRESH);

    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}` });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: prId, head_sha: 'newsha' });
    const after = await stored(prId);
    expect(after.paths).toEqual(['src/new-a.ts', 'src/new-b.ts']);
    expect(after.messages).toEqual(['New commit']);
    expect(after.pr).toMatchObject({
      title: 'New title',
      branch: 'feat/new',
      headSha: 'newsha',
      body: 'New body',
      additions: 5,
      deletions: 1,
      filesCount: 2,
    });
    await app.close();
  });

  it('clears files and commits when GitHub reports none', async () => {
    const prId = await storedPr();
    const app = await appWith({ ...FRESH, files: [], commits: [] });

    await app.inject({ method: 'GET', url: `/pulls/${prId}` });

    expect(await stored(prId)).toMatchObject({ paths: [], messages: [] });
    await app.close();
  });

  it('keeps and serves the stored detail when an insert fails', async () => {
    const prId = await storedPr();
    const before = await stored(prId);
    // Fails the commit insert, which comes after the files were replaced.
    await pg.handle.db.execute(
      sql`alter table pr_commits add constraint pr_commits_reject check (false) not valid`,
    );
    const app = await appWith(FRESH);

    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}` });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      title: 'Old title',
      head_sha: 'oldsha',
      files: [{ path: 'src/old.ts' }],
      commits: [{ message: 'Old commit' }],
    });
    expect(await stored(prId)).toEqual(before);
    await app.close();
  });

  it('does not duplicate rows when two refreshes of one PR overlap', async () => {
    const prId = await storedPr();
    const app = await appWith(FRESH);
    const { db } = pg.handle;
    const get = () => Promise.resolve(app.inject({ method: 'GET', url: `/pulls/${prId}` }));

    // Hold the PR row until both refreshes wait for a lock, then let them go.
    let requests!: Promise<unknown>;
    await db.transaction(async (tx) => {
      await tx.execute(sql`select 1 from pull_requests where id = ${prId} for update`);
      requests = Promise.all([get(), get()]);
      await vi.waitFor(
        async () => {
          const [row] = await db.execute(
            sql`select count(*)::int as waiting from pg_stat_activity where wait_event_type = 'Lock'`,
          );
          expect(row?.waiting).toBe(2);
        },
        { timeout: 10_000, interval: 25 },
      );
    });
    await requests;

    const after = await stored(prId);
    expect(after.paths).toEqual(['src/new-a.ts', 'src/new-b.ts']);
    expect(after.messages).toEqual(['New commit']);
    await app.close();
  });
});
