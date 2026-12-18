import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { createPr, createWorkspace } from './helpers/pr-fixtures.js';
import * as t from '../src/db/schema.js';
import { BriefRepository } from '../src/modules/brief/repository.js';
import type { FinishInput } from '../src/modules/brief/types.js';

/** BriefRepository over real Postgres: claim / lease / CAS / D5 brief rule / reaper (AC-28..AC-32, AC-38). */
const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const brief = (tag: string, llm: 'ok' | 'failed' = 'ok') =>
  ({
    schema_version: 1,
    head_sha: `head-${tag}`,
    files_head_sha: null,
    summary: tag,
    risks: [],
    review_focus: [],
    sources: [],
    coverage: {
      llm,
      error: null,
      input_tokens_estimated: null,
      shed: { project_context: 0, description: 0, issues: 0, callers: 0, symbols: 0, files: 0, hunks: 0, findings: 0 },
      dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
      adjusted: { severity: 0 },
      trimmed: { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 },
      files_without_patch: 0,
      redactions: { input: {}, output: {} },
    },
    generated_at: '2026-01-01T00:00:00.000Z',
    provider: 'p',
    model: 'm-new',
    tokens_in: 10,
    tokens_out: 20,
    cost_usd: 0.5,
  }) as never;

const finishInput = (tag = 'new', llm: 'ok' | 'failed' = 'ok', over: Partial<FinishInput> = {}): FinishInput => ({
  status: 'succeeded',
  error: null,
  provider: 'p',
  model: 'm-new',
  tokensIn: 10,
  tokensOut: 20,
  brief: brief(tag, llm),
  briefHeadSha: `head-${tag}`,
  generatedAt: '2026-01-01T00:00:00.000Z',
  costUsd: 0.5,
  inputFingerprint: `fp-${tag}`,
  ...over,
});

d('BriefRepository (it)', () => {
  let pg: PgFixture;
  let repo: BriefRepository;
  let wsId: string;
  let prId: string;

  beforeAll(async () => {
    pg = await startPg();
    repo = new BriefRepository(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });
  beforeEach(async () => {
    const db = pg.handle.db;
    await db.delete(t.workspaces);
    const ws = await createWorkspace(db);
    wsId = ws.id;
    prId = (await createPr(db, wsId, { headSha: 'h1', filesHeadSha: 'f1' })).pr.id;
  });

  const setRow = (v: Record<string, unknown>) =>
    pg.handle.db.update(t.prBrief).set(v).where(eq(t.prBrief.prId, prId));
  const ago = (s: number) => sql`now() - (${s} * interval '1 second')`;
  const running = async () => {
    const c = await repo.claim(prId);
    expect(await repo.markRunning(prId, c!.generationId)).toBe(true);
    return c!.generationId;
  };

  it('AC-38 getPr is workspace scoped; getPrForJob is by id', async () => {
    expect((await repo.getPr(wsId, prId))?.headSha).toBe('h1');
    const other = await createWorkspace(pg.handle.db);
    expect(await repo.getPr(other.id, prId)).toBeUndefined();
    expect((await repo.getPrForJob(prId))?.workspaceId).toBe(wsId);
  });

  it('AC-28 two concurrent claims yield exactly one generation; none while a lease is live', async () => {
    const results = await Promise.all([repo.claim(prId), repo.claim(prId)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const row = await repo.readRow(prId);
    expect(row?.status).toBe('queued');
    expect(row?.generationId).toBe(results.find(Boolean)!.generationId);
    expect(row?.leaseActive).toBe(true);
    expect(row?.dbNow).toBeInstanceOf(Date);
    expect(await repo.claim(prId)).toBeNull();
  });

  it('AC-28 queued lease: 299 s active, 301 s re-claimable; running lease: 89 s / 91 s', async () => {
    await repo.claim(prId);
    await setRow({ requestedAt: ago(299) });
    expect(await repo.claim(prId)).toBeNull();
    await setRow({ requestedAt: ago(301) });
    const c2 = await repo.claim(prId);
    expect(c2).not.toBeNull();
    expect(await repo.markRunning(prId, c2!.generationId)).toBe(true);
    await setRow({ startedAt: ago(89) });
    expect(await repo.claim(prId)).toBeNull();
    await setRow({ startedAt: ago(91) });
    expect(await repo.claim(prId)).not.toBeNull();
  });

  it('AC-28 a terminal row is re-claimable and the claim resets only the attempt group', async () => {
    const g = await running();
    expect(await repo.finish(prId, g, finishInput('a'))).toBe(true);
    const before = await repo.readRow(prId);
    expect(before?.brief?.summary).toBe('a');
    const next = await repo.claim(prId);
    expect(next).not.toBeNull();
    const after = await repo.readRow(prId);
    expect(after?.status).toBe('queued');
    expect(after?.error).toBeNull();
    expect(after?.attemptModel).toBeNull();
    expect(after?.brief).toEqual(before?.brief);
    expect(after?.generatedAt).toEqual(before?.generatedAt);
  });

  it('AC-29 expired lease reads as inactive; reaper marks every queued/running row interrupted', async () => {
    await repo.claim(prId);
    await setRow({ requestedAt: ago(400) });
    expect((await repo.readRow(prId))?.leaseActive).toBe(false);
    await setRow({ requestedAt: sql`now()` });
    expect(await repo.reapInterrupted()).toBe(1);
    const row = await repo.readRow(prId);
    expect(row?.status).toBe('failed');
    expect(row?.error).toBe('interrupted');
    expect(row?.finishedAt).toBeInstanceOf(Date);
    expect(await repo.reapInterrupted()).toBe(0);
  });

  it('AC-30 markRunning: wrong generation, wrong status or expired lease affects 0 rows', async () => {
    const c = await repo.claim(prId);
    expect(await repo.markRunning(prId, '00000000-0000-4000-8000-000000000000')).toBe(false);
    await setRow({ requestedAt: ago(301) });
    expect(await repo.markRunning(prId, c!.generationId)).toBe(false);
    await setRow({ requestedAt: sql`now()` });
    expect(await repo.markRunning(prId, c!.generationId)).toBe(true);
    expect(await repo.markRunning(prId, c!.generationId)).toBe(false); // already running
  });

  it('AC-30 finish: wrong generation, wrong status or expired lease affects 0 rows and leaves the row', async () => {
    const c = await repo.claim(prId);
    expect(await repo.finish(prId, c!.generationId, finishInput())).toBe(false); // still queued
    await repo.markRunning(prId, c!.generationId);
    expect(await repo.finish(prId, '00000000-0000-4000-8000-000000000000', finishInput())).toBe(false);
    await setRow({ startedAt: ago(91) });
    expect(await repo.finish(prId, c!.generationId, finishInput())).toBe(false);
    const row = await repo.readRow(prId);
    expect(row?.status).toBe('running');
    expect(row?.brief).toBeNull();
    await setRow({ startedAt: sql`now()` });
    expect(await repo.finish(prId, c!.generationId, finishInput())).toBe(true);
    expect(await repo.finish(prId, c!.generationId, finishInput())).toBe(false); // already terminal
  });

  it('AC-30 failQueued only on a queued row of that generation; checkOwnership reflects lease and PR heads', async () => {
    const c = await repo.claim(prId);
    expect(await repo.checkOwnership(prId, c!.generationId)).toEqual({ owned: true, headSha: 'h1', filesHeadSha: 'f1' });
    expect((await repo.checkOwnership(prId, '00000000-0000-4000-8000-000000000000')).owned).toBe(false);
    expect(await repo.failQueued(prId, '00000000-0000-4000-8000-000000000000')).toBe(false);
    await setRow({ requestedAt: ago(301) });
    expect((await repo.checkOwnership(prId, c!.generationId)).owned).toBe(false);
    await setRow({ requestedAt: sql`now()` });
    expect(await repo.failQueued(prId, c!.generationId)).toBe(true);
    expect((await repo.readRow(prId))?.error).toBe('enqueue_failed');
    expect(await repo.failQueued(prId, c!.generationId)).toBe(false);
    expect((await repo.checkOwnership(prId, c!.generationId)).owned).toBe(false);
    expect(await repo.readHeadSha(prId)).toBe('h1');
  });

  it('AC-32 finish with brief:null keeps the brief group byte-identical', async () => {
    let g = await running();
    await repo.finish(prId, g, finishInput('a'));
    const snap = async () => {
      const [r] = await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, prId));
      const { generationId, status, requestedAt, startedAt, finishedAt, error, attemptProvider, attemptModel, attemptTokensIn, attemptTokensOut, ...group } = r!;
      void [generationId, status, requestedAt, startedAt, finishedAt, error, attemptProvider, attemptModel, attemptTokensIn, attemptTokensOut];
      return JSON.stringify(group);
    };
    const before = await snap();
    g = await running();
    expect(
      await repo.finish(prId, g, finishInput('x', 'ok', { status: 'failed', error: 'revision_changed', brief: null, model: 'attempt-m' })),
    ).toBe(true);
    expect(await snap()).toBe(before);
    const row = await repo.readRow(prId);
    expect(row?.status).toBe('failed');
    expect(row?.error).toBe('revision_changed');
    expect(row?.attemptModel).toBe('attempt-m');
  });

  it('AC-32 D5 CASE: a failed-llm brief never replaces an ok brief; an ok brief replaces a failed one', async () => {
    let g = await running();
    await repo.finish(prId, g, finishInput('ok1', 'ok'));
    g = await running();
    await repo.finish(prId, g, finishInput('deg', 'failed', { status: 'failed', error: 'llm_error', model: 'm-fail' }));
    let row = await repo.readRow(prId);
    expect(row?.brief?.summary).toBe('ok1');
    expect(row?.briefHeadSha).toBe('head-ok1');
    expect(row?.inputFingerprint).toBe('fp-ok1');
    expect(row?.status).toBe('failed');
    expect(row?.attemptModel).toBe('m-fail');
    expect(row?.model).toBe('m-new');

    // a degraded brief is stored when no ok brief exists, and an ok brief later replaces it
    await pg.handle.db.delete(t.prBrief).where(eq(t.prBrief.prId, prId));
    g = await running();
    await repo.finish(prId, g, finishInput('deg2', 'failed', { status: 'failed', error: 'llm_error' }));
    expect((await repo.readRow(prId))?.brief?.summary).toBe('deg2');
    g = await running();
    await repo.finish(prId, g, finishInput('ok2', 'ok'));
    row = await repo.readRow(prId);
    expect(row?.brief?.summary).toBe('ok2');
    expect(row?.schemaVersion).toBe(1);
    expect(row?.generatedAt?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('AC-27 a row without schema_version reads as brief null', async () => {
    await repo.claim(prId);
    await setRow({ json: { legacy: true } });
    expect((await repo.readRow(prId))?.brief).toBeNull();
  });

  it('AC-32 getFindingsForHead: latest review per agent for the files revision, scoped by workspace', async () => {
    const db = pg.handle.db;
    const [rv] = await db
      .insert(t.reviews)
      .values({ workspaceId: wsId, prId, agentId: null, kind: 'review', headSha: 'f1' })
      .returning();
    await db.insert(t.findings).values([
      { reviewId: rv!.id, file: 'a.ts', startLine: 1, endLine: 2, severity: 'high', category: 'c', title: 'open', rationale: 'r', confidence: 1 },
      { reviewId: rv!.id, file: 'b.ts', startLine: 3, endLine: 3, severity: 'low', category: 'c', title: 'dis', rationale: 'r', confidence: 1, dismissedAt: new Date() },
    ]);
    const r = await repo.getFindingsForHead(wsId, prId, 'f1');
    expect(r.reviewForHead).toBe(true);
    expect(r.open.map((f) => f.title)).toEqual(['open']);
    expect(r.statuses.map((s) => s.status).sort()).toEqual(['dismissed', 'open']);
    expect((await repo.getFindingsForHead(wsId, prId, 'other')).reviewForHead).toBe(false);
    expect((await repo.getFindingsForHead(wsId, prId, null)).reviewForHead).toBe(false);
    const other = await createWorkspace(db);
    expect((await repo.getFindingsForHead(other.id, prId, 'f1')).reviewForHead).toBe(false);
  });
});
