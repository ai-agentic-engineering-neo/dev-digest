import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { SmartDiff } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('GET /pulls/:id/smart-diff (Testcontainers pg)', () => {
  let pg: PgFixture;
  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('groups the PR files before any review, and 404s an unknown PR', async () => {
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces);
    const workspaceId = ws!.id;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'smart', fullName: 'acme/smart' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 'x',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc',
        additions: 3,
        deletions: 0,
        filesCount: 2,
        status: 'needs_review',
      })
      .returning();
    await db.insert(t.prFiles).values([
      { prId: pr!.id, path: 'pnpm-lock.yaml', additions: 2, deletions: 0 },
      { prId: pr!.id, path: 'src/a.ts', additions: 1, deletions: 0 },
    ]);
    const app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: { secrets: new MockSecretsProvider() },
    });

    const res = await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = SmartDiff.parse(res.json());
    expect(body.groups.map((g) => g.files.map((f) => f.path))).toEqual([
      ['src/a.ts'],
      [],
      [],
      [],
      ['pnpm-lock.yaml'],
    ]);

    const missing = await app.inject({
      method: 'GET',
      url: '/pulls/00000000-0000-0000-0000-000000000000/smart-diff',
    });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });

  interface StoredReview {
    agentId: string | null;
    /** Minute of `createdAt`: a bigger number is a newer review. */
    minute: number;
    kind?: 'review' | 'summary';
    /** Defaults to the workspace of the PR. */
    workspaceId?: string;
    findings: { line: number; file?: string; dismissed?: boolean }[];
  }

  /**
   * Stores a PR with two files and its reviews (inserted in the given order),
   * then returns `finding_lines` per file as the route answers them.
   */
  async function findingLines(number: number, stored: StoredReview[]) {
    const { db } = pg.handle;
    // The seeded workspace is the one the app resolves for a request.
    const [seeded] = await db
      .select()
      .from(t.pullRequests)
      .where(eq(t.pullRequests.number, 482));
    const workspaceId = seeded!.workspaceId;
    const name = `smart-${number}`;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number,
        title: 'x',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc',
        additions: 2,
        deletions: 0,
        filesCount: 2,
        status: 'needs_review',
      })
      .returning();
    await db.insert(t.prFiles).values([
      { prId: pr!.id, path: 'src/a.ts', additions: 1, deletions: 0 },
      { prId: pr!.id, path: 'src/b.ts', additions: 1, deletions: 0 },
    ]);
    for (const r of stored) {
      const [review] = await db
        .insert(t.reviews)
        .values({
          workspaceId: r.workspaceId ?? workspaceId,
          prId: pr!.id,
          agentId: r.agentId,
          kind: r.kind ?? 'review',
          createdAt: new Date(Date.UTC(2026, 0, 1, 0, r.minute)),
        })
        .returning();
      await db.insert(t.findings).values(
        r.findings.map((f) => ({
          reviewId: review!.id,
          file: f.file ?? 'src/a.ts',
          startLine: f.line,
          endLine: f.line,
          severity: 'WARNING',
          category: 'bug',
          title: `finding ${f.line}`,
          rationale: 'because',
          confidence: 0.8,
          dismissedAt: f.dismissed ? new Date() : null,
        })),
      );
    }

    const app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: { secrets: new MockSecretsProvider() },
    });
    try {
      const res = await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/smart-diff` });
      expect(res.statusCode).toBe(200);
      return Object.fromEntries(
        SmartDiff.parse(res.json()).groups.flatMap((g) =>
          g.files.map((f) => [f.path, f.finding_lines]),
        ),
      );
    } finally {
      await app.close();
    }
  }

  it('takes the newest review of each agent by createdAt and leaves dismissed findings out', async () => {
    const one = randomUUID();
    const two = randomUUID();
    // The older review is stored first: only `createdAt` makes the other one newer.
    const lines = await findingLines(2, [
      { agentId: one, minute: 1, findings: [{ line: 20 }] },
      {
        agentId: one,
        minute: 3,
        findings: [
          { line: 10 },
          { line: 11, dismissed: true },
          { line: 5, file: 'src/b.ts', dismissed: true },
        ],
      },
      { agentId: two, minute: 2, findings: [{ line: 30 }] },
    ]);
    expect(lines).toEqual({ 'src/a.ts': [10, 30], 'src/b.ts': [] });
  });

  it('includes the newest review without an agent', async () => {
    const lines = await findingLines(3, [
      { agentId: null, minute: 1, findings: [{ line: 50 }] },
      { agentId: null, minute: 3, findings: [{ line: 60 }] },
      { agentId: randomUUID(), minute: 2, findings: [{ line: 30 }] },
    ]);
    expect(lines['src/a.ts']).toEqual([30, 60]);
  });

  it('ignores a summary, even one newer than the review of the same agent', async () => {
    const one = randomUUID();
    const lines = await findingLines(4, [
      { agentId: one, minute: 1, findings: [{ line: 10 }] },
      { agentId: one, minute: 2, kind: 'summary', findings: [{ line: 40 }] },
    ]);
    expect(lines['src/a.ts']).toEqual([10]);
  });

  it('does not show a review of another workspace stored for the same PR', async () => {
    const [other] = await pg.handle.db
      .insert(t.workspaces)
      .values({ name: 'smart-other' })
      .returning();
    const lines = await findingLines(5, [
      { agentId: randomUUID(), minute: 1, findings: [{ line: 10 }] },
      { agentId: randomUUID(), minute: 2, workspaceId: other!.id, findings: [{ line: 70 }] },
    ]);
    expect(lines['src/a.ts']).toEqual([10]);
  });
});
