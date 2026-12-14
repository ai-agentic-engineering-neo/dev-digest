import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { ReviewRepository } from '../src/modules/reviews/repository.js';
import { REAPED_RUN_ERROR } from '../src/modules/reviews/constants.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const END = { durationMs: 5, tokensIn: 1, tokensOut: 1, findingsCount: 0, grounding: '0/0 passed' };

d('review run repository: queued → running → ended (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repo: ReviewRepository;
  let workspaceId: string;
  let prId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [r] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'runs', fullName: 'acme/runs' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: r!.id,
        number: 1,
        title: 'x',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'h',
        additions: 0,
        deletions: 0,
        filesCount: 0,
        status: 'needs_review',
      })
      .returning();
    prId = pr!.id;
    repo = new ReviewRepository(db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const create = () =>
    repo.createAgentRun({ workspaceId, agentId: null, prId, provider: 'openai', model: 'm' });
  const row = async (id: string) =>
    (await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, id)))[0]!;

  it('a new run is queued, then running with started_at, then ended with finished_at', async () => {
    const id = await create();
    // Expect: queued without timestamps.
    expect(await row(id)).toMatchObject({ status: 'queued', startedAt: null, finishedAt: null });

    // Expect: the first start wins, a second start is refused.
    expect(await repo.markRunStarted(id)).toBe(true);
    expect(await repo.markRunStarted(id)).toBe(false);
    const started = await row(id);
    expect(started.status).toBe('running');
    expect(started.startedAt).not.toBeNull();

    // Expect: ending stamps finished_at.
    expect(await repo.completeAgentRun(id, { ...END, status: 'done' })).toBe(true);
    expect(await row(id)).toMatchObject({ status: 'done' });
    expect((await row(id)).finishedAt).not.toBeNull();
  });

  it('an ended run is never overwritten (a late done does not undo a cancel)', async () => {
    const id = await create();
    await repo.markRunStarted(id);
    // Expect: cancel works on a running run.
    expect(await repo.cancelRunIfRunning(id)).toBe(true);
    // Expect: the runner finishing afterwards changes nothing.
    expect(await repo.completeAgentRun(id, { ...END, status: 'done' })).toBe(false);
    expect((await row(id)).status).toBe('cancelled');
  });

  it('a queued run can be cancelled, and then cannot be started', async () => {
    const id = await create();
    // Expect: cancelled with finished_at while still queued.
    expect(await repo.cancelRunIfRunning(id)).toBe(true);
    const r = await row(id);
    expect(r.status).toBe('cancelled');
    expect(r.finishedAt).not.toBeNull();
    // Expect: it never starts.
    expect(await repo.markRunStarted(id)).toBe(false);
  });

  it('the boot reaper fails queued and running runs with the restart error, and leaves ended ones', async () => {
    const queued = await create();
    const running = await create();
    await repo.markRunStarted(running);
    const done = await create();
    await repo.markRunStarted(done);
    await repo.completeAgentRun(done, { ...END, status: 'done' });

    await repo.reapStaleRunningRuns();

    // Expect: in-flight runs failed with the error text and finished_at.
    for (const id of [queued, running]) {
      const r = await row(id);
      expect(r.status).toBe('failed');
      expect(r.error).toBe(REAPED_RUN_ERROR);
      expect(r.finishedAt).not.toBeNull();
    }
    // Expect: the done run is untouched.
    expect((await row(done)).status).toBe('done');
  });

  it('withTransaction rolls everything back when the callback throws', async () => {
    let id = '';
    await expect(
      repo.withTransaction(async (tx) => {
        id = await tx.createAgentRun({ workspaceId, agentId: null, prId, provider: null, model: null });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    // Expect: the row written inside the transaction is gone.
    const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, id));
    expect(rows).toHaveLength(0);
  });
});
