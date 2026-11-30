import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { SmartDiffResponse } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

d('GET /pulls/:id/smart-diff (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let seq = 0;
  const openai = new MockLLMProvider('openai');
  const anthropic = new MockLLMProvider('anthropic');

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const app = () =>
    buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient({ diff: '' }), llm: { openai, anthropic } },
    });

  async function makePr() {
    const db = pg.handle.db;
    const name = `smart-${seq++}`;
    const [repo] = await db.insert(t.repos).values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` }).returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 'T',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'abc',
        additions: 0,
        deletions: 0,
        filesCount: 3,
        status: 'needs_review',
        body: '',
      })
      .returning();
    await db.insert(t.prFiles).values([
      { prId: pr!.id, path: 'pnpm-lock.yaml', additions: 40, deletions: 2, patch: null },
      { prId: pr!.id, path: 'src/a.ts', additions: 5, deletions: 1, patch: null },
      { prId: pr!.id, path: 'src/a.test.ts', additions: 3, deletions: 0, patch: null },
    ]);
    return pr!;
  }

  async function addReview(prId: string, fs: { line: number; dismissed?: boolean }[]) {
    const db = pg.handle.db;
    const [rev] = await db.insert(t.reviews).values({ workspaceId, prId, kind: 'review' }).returning();
    await db.insert(t.findings).values(
      fs.map((f) => ({
        reviewId: rev!.id,
        file: 'src/a.ts',
        startLine: f.line,
        endLine: f.line,
        severity: 'WARNING',
        category: 'bug',
        title: 'x',
        rationale: 'r',
        confidence: 0.5,
        dismissedAt: f.dismissed ? new Date() : null,
      })),
    );
  }

  it('is contract-valid, works before any review, and never calls a model', async () => {
    const a = await app();
    const pr = await makePr();
    const res = await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = SmartDiffResponse.parse(res.json());
    expect(body.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(body.groups[4]!.files.map((f) => f.path)).toEqual(['pnpm-lock.yaml']);
    expect(body.groups.flatMap((g) => g.files).every((f) => f.finding_lines.length === 0)).toBe(true);
    expect(body.split_suggestion.total_lines).toBe(51);
    expect(openai.calls).toHaveLength(0);
    expect(anthropic.calls).toHaveLength(0);
    await a.close();
  });

  it('collects finding lines across all reviews, excluding dismissed', async () => {
    const a = await app();
    const pr = await makePr();
    await addReview(pr.id, [{ line: 9 }, { line: 4, dismissed: true }]);
    await addReview(pr.id, [{ line: 2 }, { line: 9 }]);
    const body = SmartDiffResponse.parse((await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` })).json());
    expect(body.groups[0]!.files.find((f) => f.path === 'src/a.ts')!.finding_lines).toEqual([2, 9]);
    expect(openai.calls).toHaveLength(0);
    await a.close();
  });

  it('404 for an unknown PR, 422 for a non-uuid id', async () => {
    const a = await app();
    expect((await a.inject({ method: 'GET', url: `/pulls/${randomUUID()}/smart-diff` })).statusCode).toBe(404);
    expect((await a.inject({ method: 'GET', url: '/pulls/not-a-uuid/smart-diff' })).statusCode).toBe(422);
    await a.close();
  });
});
