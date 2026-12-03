import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { RunResult } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';

d('GET /runs/:id (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let otherWorkspaceId: string;
  let prId: string;
  let otherPrId: string;
  let agentId: string;

  const app = () =>
    buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient() },
    });

  async function seedPr(ws: string, name: string) {
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws,
        repoId: repo!.id,
        number: 1,
        title: 'PR',
        author: 'dev',
        branch: 'feat',
        base: 'main',
        headSha: 'abc',
        additions: 0,
        deletions: 0,
        filesCount: 0,
        status: 'needs_review',
        body: '',
      })
      .returning();
    return pr!;
  }

  async function seedRun(opts: { ws: string; prId: string | null; status: string; withReview?: boolean; verdict?: string }) {
    const [run] = await pg.handle.db
      .insert(t.agentRuns)
      .values({
        workspaceId: opts.ws,
        agentId,
        prId: opts.prId,
        provider: 'openai',
        model: 'gpt-4.1',
        status: opts.status,
      })
      .returning();
    if (opts.withReview && opts.prId) {
      const [review] = await pg.handle.db
        .insert(t.reviews)
        .values({
          workspaceId: opts.ws,
          prId: opts.prId,
          agentId,
          runId: run!.id,
          kind: 'review',
          verdict: opts.verdict ?? 'request_changes',
          summary: 'Found problems.',
          score: 40,
          model: 'gpt-4.1',
        })
        .returning();
      await pg.handle.db.insert(t.findings).values([
        {
          reviewId: review!.id,
          file: 'src/a.ts',
          startLine: 3,
          endLine: 4,
          severity: 'CRITICAL',
          category: 'bug',
          title: 'Null deref',
          rationale: 'Can be null.',
          confidence: 0.9,
        },
        {
          reviewId: review!.id,
          file: 'src/b.ts',
          startLine: 1,
          endLine: 1,
          severity: 'SUGGESTION',
          category: 'style',
          title: 'Naming',
          rationale: 'Rename.',
          confidence: 0.5,
        },
      ]);
    }
    return run!;
  }

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'someone-else' }).returning();
    otherWorkspaceId = other!.id;
    const [agent] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.workspaceId, workspaceId)).limit(1);
    agentId = agent!.id;
    prId = (await seedPr(workspaceId, 'runs-a')).id;
    otherPrId = (await seedPr(otherWorkspaceId, 'runs-b')).id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('a done run returns RunResult with its review and findings', async () => {
    const run = await seedRun({ ws: workspaceId, prId, status: 'done', withReview: true });
    const res = await (await app()).inject({ method: 'GET', url: `/runs/${run.id}` });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(RunResult.safeParse(body).success).toBe(true);
    expect(body.run).toMatchObject({ run_id: run.id, status: 'done', pr_id: prId });
    expect(body.review).toMatchObject({ run_id: run.id, verdict: 'request_changes', score: 40, kind: 'review' });
    expect(body.review.findings.map((f: { title: string }) => f.title).sort()).toEqual(['Naming', 'Null deref']);
  });

  it('a running run has review:null', async () => {
    // buildApp reaps leftover 'running' rows on boot, so seed the run AFTER the app exists.
    const a = await app();
    const run = await seedRun({ ws: workspaceId, prId, status: 'running' });
    const res = await a.inject({ method: 'GET', url: `/runs/${run.id}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().run.status).toBe('running');
    expect(res.json().review).toBeNull();
  });

  it('an unknown legacy verdict is served as null instead of a 500', async () => {
    const run = await seedRun({ ws: workspaceId, prId, status: 'done', withReview: true, verdict: 'needs_work' });
    const res = await (await app()).inject({ method: 'GET', url: `/runs/${run.id}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().review.verdict).toBeNull();
  });

  it('a run of another workspace and an unknown id are both 404 not_found', async () => {
    const foreign = await seedRun({ ws: otherWorkspaceId, prId: otherPrId, status: 'done' });
    const a = await app();
    for (const id of [foreign.id, UNKNOWN_UUID]) {
      const res = await a.inject({ method: 'GET', url: `/runs/${id}` });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('not_found');
    }
  });

  it('a non-uuid id is a 422 validation error', async () => {
    const res = await (await app()).inject({ method: 'GET', url: '/runs/not-a-uuid' });
    expect(res.statusCode).toBe(422);
  });

  it('a run whose PR was deleted serves pr_id: null (FK ON DELETE SET NULL)', async () => {
    const doomed = await seedPr(workspaceId, 'runs-doomed');
    const run = await seedRun({ ws: workspaceId, prId: doomed.id, status: 'failed' });
    await pg.handle.db.delete(t.pullRequests).where(eq(t.pullRequests.id, doomed.id));

    const res = await (await app()).inject({ method: 'GET', url: `/runs/${run.id}` });
    expect(res.statusCode).toBe(200);
    expect(res.json().run.pr_id).toBeNull();
    expect(RunResult.safeParse(res.json()).success).toBe(true);
  });
});
