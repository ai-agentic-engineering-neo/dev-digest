import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import {
  PrBriefState,
  type CompletionRequest,
  type CompletionResult,
  type LLMProvider,
  type ModelInfo,
  type StructuredRequest,
  type StructuredResult,
} from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { createPr, createReviewWithFindings, createWorkspace } from './helpers/pr-fixtures.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import type { ContainerOverrides } from '../src/platform/container.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import { ExternalServiceError } from '../src/platform/errors.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';

/**
 * PR Risk Brief lifecycle over a real Postgres (spec pr-risk-brief): GET state,
 * staleness, fingerprint, legacy rows, claim / single-flight, leases, CAS,
 * boot reaper, enqueue failure, rate limit, ownership.
 * AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-34, AC-35, AC-38.
 * Local LLMProvider fake only; no network, no real key.
 */
const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[brief-lifecycle] Docker not available — skipping integration tests.');
}

const SESSION = 'src/auth/session.ts';
const realSetTimeout = globalThis.setTimeout;
const sleep = (ms: number) => new Promise<void>((r) => realSetTimeout(r, ms));
async function until(cond: () => boolean | Promise<boolean>, ms = 20_000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await sleep(25);
  }
  throw new Error('until(): condition not met in time');
}
function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const requestText = (req: StructuredRequest<unknown>) => req.messages.map((m) => m.content).join('\n');
function idsIn(req: StructuredRequest<unknown>, kind: string): string[] {
  const found = requestText(req).match(new RegExp(`\\b${kind}:\\d+(?:\\.\\d+)?\\b`, 'g')) ?? [];
  return [...new Set(found)];
}
function goodOutput(req: StructuredRequest<unknown>) {
  const file = idsIn(req, 'file')[0] ?? 'file:0';
  const finding = idsIn(req, 'finding')[0];
  return {
    summary: 'Moves session handling to a token store.',
    risks: [
      {
        title: 'Session expiry handling in auth middleware',
        severity: 'medium',
        kind: 'auth',
        explanation: 'Check how expiry is handled.',
        evidence: [file, finding].filter((x): x is string => Boolean(x)),
      },
    ],
    review_focus: [{ anchor: file, reason: 'Start here.', evidence: [] }],
  };
}

class FakeLLM implements LLMProvider {
  readonly id = 'openai' as const;
  calls: StructuredRequest<unknown>[] = [];
  behavior: (req: StructuredRequest<unknown>) => Promise<unknown> = async (req) => goodOutput(req);
  async listModels(): Promise<ModelInfo[]> {
    return [];
  }
  async complete(_req: CompletionRequest): Promise<CompletionResult> {
    throw new Error('unexpected complete()');
  }
  async embed(): Promise<number[][]> {
    return [];
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls.push(req as StructuredRequest<unknown>);
    const data = await this.behavior(req as StructuredRequest<unknown>);
    const parsed = req.schema.safeParse(data);
    if (!parsed.success) {
      throw new ExternalServiceError('Fake structured output failed schema validation', { raw: JSON.stringify(data) });
    }
    return {
      data: parsed.data,
      model: req.model,
      tokensIn: 1200,
      tokensOut: 300,
      costUsd: 0.002,
      raw: JSON.stringify(data),
      attempts: 1,
    };
  }
}

type RowSeed = {
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  requestedAgo: number;
  startedAgo?: number | null;
  error?: string | null;
};

d('brief lifecycle (integration)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  const llm = new FakeLLM();
  /** Awaited inside the blast read: DURING fact collection, after the generation went running. */
  const hooks: { onBlast: (() => Promise<void>) | null } = { onBlast: null };
  const repoIntel = {
    getBlastRadius: async () => {
      await hooks.onBlast?.();
      return {
        changedSymbols: [],
        callers: [],
        impactedEndpoints: [],
        degraded: true,
        reason: 'no_data',
        indexSha: null,
        indexedAt: null,
        callersTotal: {},
        truncated: false,
      };
    },
  } as unknown as RepoIntel;

  const db = () => pg.handle.db;
  async function makeApp(nodeEnv: 'test' | 'development' = 'test', over: Partial<ContainerOverrides> = {}) {
    const config = loadConfig({ ...process.env, NODE_ENV: nodeEnv, LOG_LEVEL: 'silent' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: db(),
      overrides: {
        git: new MockGitClient({ head: 'unused' }),
        github: new MockGitHubClient(),
        repoIntel,
        tokenizer: { count: (s: string) => Math.ceil(s.length / 4) },
        secrets: { get: async () => undefined },
        llm: { openrouter: llm, openai: llm, anthropic: llm },
        ...over,
      },
    });
  }

  async function newPr() {
    const { pr } = await createPr(db(), workspaceId, {
      headSha: 'head-1',
      filesHeadSha: 'head-1',
      files: [
        { path: SESSION, additions: 10, deletions: 2, patch: '@@ -1,3 +1,12 @@\n+x\n ctx\n' },
        { path: 'src/util.ts', additions: 1, deletions: 0, patch: '@@ -1,1 +1,2 @@\n+y\n' },
      ],
    });
    const { findings } = await createReviewWithFindings(db(), {
      workspaceId,
      prId: pr.id,
      agentId: null,
      headSha: 'head-1',
      findings: [{ file: SESSION, startLine: 2 }],
    });
    return { prId: pr.id, findingId: findings[0]!.id };
  }

  const post = (id: string, a = app) => a.inject({ method: 'POST', url: `/pulls/${id}/brief` });
  const get = (id: string, a = app) => a.inject({ method: 'GET', url: `/pulls/${id}/brief` });
  async function state(id: string, a = app): Promise<PrBriefState> {
    const res = await get(id, a);
    expect(res.statusCode).toBe(200);
    return PrBriefState.parse(res.json());
  }
  async function waitTerminal(id: string, a = app): Promise<PrBriefState> {
    let last: PrBriefState | undefined;
    await until(async () => {
      const res = await get(id, a);
      if (res.statusCode !== 200) return false;
      last = PrBriefState.parse(res.json());
      return last.latest_generation?.status === 'succeeded' || last.latest_generation?.status === 'failed';
    });
    await a.container.jobs.onIdle();
    return last!;
  }
  async function generate(id: string, a = app): Promise<PrBriefState> {
    const res = await post(id, a);
    expect(res.statusCode).toBe(202);
    return waitTerminal(id, a);
  }
  const rowOf = async (prId: string) => (await db().select().from(t.prBrief).where(eq(t.prBrief.prId, prId)))[0];
  const jobsOf = async () => (await db().select().from(t.jobs)).filter((j) => j.kind === 'brief-generate');
  /** Inserts a lifecycle row with lease ages simulated on the DB clock. */
  async function putRow(prId: string, r: RowSeed): Promise<string> {
    const generationId = randomUUID();
    const started = r.startedAgo == null ? sql`null` : sql`now() - make_interval(secs => ${r.startedAgo})`;
    await db().execute(sql`
      insert into pr_brief (pr_id, generation_id, status, requested_at, started_at, error)
      values (${prId}, ${generationId}, ${r.status}, now() - make_interval(secs => ${r.requestedAgo}), ${started}, ${r.error ?? null})
      on conflict (pr_id) do update set generation_id = excluded.generation_id, status = excluded.status,
        requested_at = excluded.requested_at, started_at = excluded.started_at, error = excluded.error`);
    return generationId;
  }

  beforeAll(async () => {
    pg = await startPg();
    ({ workspaceId } = await seed(db()));
    app = await makeApp();
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });
  beforeEach(() => {
    llm.calls = [];
    llm.behavior = async (req) => goodOutput(req);
    hooks.onBlast = null;
  });

  // ------------------------------------------------------------------ AC-24
  it('AC-24 GET before any generation answers state "never": brief and latest_generation null, not stale', async () => {
    const { prId } = await newPr();
    const res = await get(prId);
    expect(res.statusCode).toBe(200);
    expect(PrBriefState.parse(res.json())).toEqual({
      brief: null,
      latest_generation: null,
      stale: false,
      stale_reasons: [],
      pr_head_sha: 'head-1',
    });
  });

  it('AC-24 after a generation GET returns the brief and the succeeded generation with its timestamps', async () => {
    const { prId } = await newPr();
    const res = await post(prId);
    expect(res.statusCode).toBe(202);
    const accepted = res.json() as { generation_id: string; status: string };
    expect(accepted.status).toBe('queued');
    const s = await waitTerminal(prId);
    expect(s.latest_generation).toMatchObject({ generation_id: accepted.generation_id, status: 'succeeded', error: null });
    expect(s.latest_generation?.started_at).not.toBeNull();
    expect(s.latest_generation?.finished_at).not.toBeNull();
    expect(s.brief?.head_sha).toBe('head-1');
    expect(s.brief?.coverage.llm).toBe('ok');
    expect(s.stale).toBe(false);
  });

  // ------------------------------------------------------------------ AC-25
  it('AC-25 a brief for an older head reads stale with head_changed and the current pr_head_sha', async () => {
    const { prId } = await newPr();
    const s1 = await generate(prId);
    expect(s1.stale).toBe(false);
    await db().update(t.pullRequests).set({ headSha: 'head-2' }).where(eq(t.pullRequests.id, prId));
    const s2 = await state(prId);
    expect(s2.stale).toBe(true);
    expect(s2.stale_reasons).toContain('head_changed');
    expect(s2.pr_head_sha).toBe('head-2');
    expect(s2.brief?.head_sha).toBe('head-1');
  });

  it('AC-25 with no brief the state is never stale, even while a generation is queued', async () => {
    const { prId } = await newPr();
    await putRow(prId, { status: 'queued', requestedAgo: 5 });
    const s = await state(prId);
    expect(s.brief).toBeNull();
    expect(s.latest_generation?.status).toBe('queued');
    expect(s.stale).toBe(false);
    expect(s.stale_reasons).toEqual([]);
  });

  // ------------------------------------------------------------------ AC-26
  it('AC-26 right after a successful generation GET is not stale (runner and GET share one fingerprint); a finding status change then adds inputs_changed', async () => {
    const { prId, findingId } = await newPr();
    await generate(prId);
    const fresh = await state(prId);
    expect(fresh.stale).toBe(false);
    expect(fresh.stale_reasons).toEqual([]);
    expect((await rowOf(prId))?.inputFingerprint).toMatch(/^[0-9a-f]{64}$/);

    await db().update(t.findings).set({ dismissedAt: new Date() }).where(eq(t.findings.id, findingId));
    const changed = await state(prId);
    expect(changed.stale).toBe(true);
    expect(changed.stale_reasons).toEqual(['inputs_changed']);
  });

  it('AC-26 a changed PR title is an inputs change too', async () => {
    const { prId } = await newPr();
    await generate(prId);
    expect((await state(prId)).stale).toBe(false);
    await db().update(t.pullRequests).set({ title: 'A different title' }).where(eq(t.pullRequests.id, prId));
    const s = await state(prId);
    expect(s.stale).toBe(true);
    expect(s.stale_reasons).toContain('inputs_changed');
  });

  // ------------------------------------------------------------------ AC-27
  it('AC-27 a legacy row (null schema_version, old PrBrief json) reads brief null with the row status; nothing is thrown or deleted', async () => {
    const { prId } = await newPr();
    const generationId = randomUUID();
    await db().insert(t.prBrief).values({
      prId,
      json: { intent: { intent: 'x', in_scope: [], out_of_scope: [] }, risks: { risks: [] } },
      generationId,
      status: 'succeeded',
      requestedAt: new Date(),
      startedAt: new Date(),
      finishedAt: new Date(),
    });
    const s = await state(prId);
    expect(s.brief).toBeNull();
    expect(s.latest_generation).toMatchObject({ generation_id: generationId, status: 'succeeded' });
    const row = await rowOf(prId);
    expect(row?.json).not.toBeNull();
  });

  it('EC-25 (AC-27) a schema_version row whose json fails PrRiskBrief parsing reads brief null; the next success overwrites it', async () => {
    const { prId } = await newPr();
    await db().insert(t.prBrief).values({
      prId,
      json: { unexpected: true },
      schemaVersion: 1,
      briefHeadSha: 'head-1',
      generationId: randomUUID(),
      status: 'succeeded',
      requestedAt: new Date(Date.now() - 600_000),
      startedAt: new Date(Date.now() - 599_000),
      finishedAt: new Date(Date.now() - 598_000),
    });
    expect((await state(prId)).brief).toBeNull();
    expect(await rowOf(prId)).toBeDefined();
    const after = await generate(prId);
    expect(after.brief?.coverage.llm).toBe('ok');
    expect((await rowOf(prId))?.schemaVersion).toBe(1);
  });

  // ------------------------------------------------------------------ AC-28
  it('AC-28 POST claims one generation, enqueues exactly one job and answers 202 {generation_id, status}', async () => {
    const { prId } = await newPr();
    const res = await post(prId);
    expect(res.statusCode).toBe(202);
    const body = res.json() as { generation_id: string; status: string };
    expect(body.status).toBe('queued');
    expect((await rowOf(prId))?.generationId).toBe(body.generation_id);
    await waitTerminal(prId);
    const jobs = (await jobsOf()).filter((j) => (j.payload as { prId?: string }).prId === prId);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.payload).toMatchObject({ prId, generationId: body.generation_id });
  });

  it('EC-1 (AC-28) two concurrent POSTs yield one claim, one job and the same generation_id', async () => {
    const gate = deferred();
    llm.behavior = async (req) => {
      await gate.promise;
      return goodOutput(req);
    };
    const { prId } = await newPr();
    try {
      const [a, b] = await Promise.all([post(prId), post(prId)]);
      expect(a.statusCode).toBe(202);
      expect(b.statusCode).toBe(202);
      expect(a.json().generation_id).toBe(b.json().generation_id);
      const jobs = (await jobsOf()).filter((j) => (j.payload as { prId?: string }).prId === prId);
      expect(jobs).toHaveLength(1);
    } finally {
      gate.resolve();
    }
    await waitTerminal(prId);
  });

  it('AC-28 WHILE a generation is active POST answers 202 with the active id, claims nothing and enqueues nothing', async () => {
    const { prId } = await newPr();
    const active = await putRow(prId, { status: 'running', requestedAgo: 5, startedAgo: 3 });
    const res = await post(prId);
    expect(res.statusCode).toBe(202);
    expect(res.json().generation_id).toBe(active);
    expect((await rowOf(prId))?.generationId).toBe(active);
    expect((await jobsOf()).filter((j) => (j.payload as { prId?: string }).prId === prId)).toHaveLength(0);
  });

  // ------------------------------------------------------------------ AC-29
  it.each([
    ['queued', 100, null, 'queued'],
    ['queued', 301, null, 'failed'],
    ['running', 120, 10, 'running'],
    ['running', 200, 91, 'failed'],
  ] as const)(
    'AC-29 a %s row requested %is ago (started %s) reads %s on the DB clock, without writing',
    async (status, requestedAgo, startedAgo, expected) => {
      const { prId } = await newPr();
      await putRow(prId, { status, requestedAgo, startedAgo });
      const s = await state(prId);
      expect(s.latest_generation?.status).toBe(expected);
      if (expected === 'failed') expect(s.latest_generation?.error).toBe('interrupted');
      expect((await rowOf(prId))?.status).toBe(status);
    },
  );

  it('EC-2 (AC-29) POST over an expired lease takes over with a new generation and one job', async () => {
    const { prId } = await newPr();
    const dead = await putRow(prId, { status: 'queued', requestedAgo: 301 });
    const res = await post(prId);
    expect(res.statusCode).toBe(202);
    expect(res.json().generation_id).not.toBe(dead);
    const done = await waitTerminal(prId);
    expect(done.latest_generation?.generation_id).toBe(res.json().generation_id);
    expect(done.latest_generation?.status).toBe('succeeded');
  });

  it.each(['queued', 'running'] as const)(
    'EC-3 (AC-29) the boot reaper marks a %s generation failed/interrupted in the row',
    async (status) => {
      const { prId } = await newPr();
      await putRow(prId, { status, requestedAgo: 5, startedAgo: status === 'running' ? 4 : null });
      const app2 = await makeApp();
      try {
        const row = await rowOf(prId);
        expect(row?.status).toBe('failed');
        expect(row?.error).toBe('interrupted');
        expect(row?.finishedAt).not.toBeNull();
      } finally {
        await app2.close();
      }
    },
  );

  // ------------------------------------------------------------------ AC-30
  it('EC-45 (AC-30) a model answer after the running lease expired is discarded: the terminal CAS writes nothing', async () => {
    const gate = deferred();
    llm.behavior = async (req) => {
      await gate.promise;
      return goodOutput(req);
    };
    const { prId } = await newPr();
    const res = await post(prId);
    expect(res.statusCode).toBe(202);
    try {
      await until(() => llm.calls.length === 1);
      await db().execute(sql`update pr_brief set started_at = now() - interval '200 seconds' where pr_id = ${prId}`);
    } finally {
      gate.resolve();
    }
    await app.container.jobs.onIdle();
    const row = await rowOf(prId);
    expect(row?.status).toBe('running');
    expect(row?.json).toBeNull();
    const s = await state(prId);
    expect(s.brief).toBeNull();
    expect(s.latest_generation).toMatchObject({ status: 'failed', error: 'interrupted' });
  });

  it('EC-44 (AC-30) a lease that expired between fact collection and the request: no provider request, nothing written', async () => {
    const { prId } = await newPr();
    hooks.onBlast = async () => {
      await db().execute(sql`update pr_brief set started_at = now() - interval '200 seconds' where pr_id = ${prId}`);
    };
    const res = await post(prId);
    expect(res.statusCode).toBe(202);
    await until(async () => (await state(prId)).latest_generation?.status === 'failed');
    await app.container.jobs.onIdle();
    expect(llm.calls).toHaveLength(0);
    const row = await rowOf(prId);
    expect(row?.json).toBeNull();
    expect(row?.status).toBe('running');
    expect((await state(prId)).latest_generation?.error).toBe('interrupted');
  });

  it('AC-30 a generation taken over by another id before the request: no provider request and the new row is untouched', async () => {
    const { prId } = await newPr();
    const other = randomUUID();
    hooks.onBlast = async () => {
      await db().update(t.prBrief).set({ generationId: other }).where(eq(t.prBrief.prId, prId));
    };
    const res = await post(prId);
    expect(res.statusCode).toBe(202);
    await app.container.jobs.onIdle();
    expect(llm.calls).toHaveLength(0);
    const row = await rowOf(prId);
    expect(row?.generationId).toBe(other);
    expect(row?.json).toBeNull();
    expect(row?.status).toBe('running');
  });

  // ------------------------------------------------------------------ AC-34
  it('AC-34 when enqueue throws after a successful claim: 503 brief_enqueue_failed and the generation is failed/enqueue_failed', async () => {
    const { prId } = await newPr();
    const spy = vi.spyOn(app.container.jobs, 'enqueue').mockRejectedValueOnce(new Error('queue down'));
    try {
      const res = await post(prId);
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('brief_enqueue_failed');
    } finally {
      spy.mockRestore();
    }
    const row = await rowOf(prId);
    expect(row?.status).toBe('failed');
    expect(row?.error).toBe('enqueue_failed');
    expect((await state(prId)).latest_generation).toMatchObject({ status: 'failed', error: 'enqueue_failed' });
  });

  // ------------------------------------------------------------------ AC-35
  it('AC-35 the POST route is rate limited to 6 per minute: the 7th answers 429', async () => {
    const limited = await makeApp('development');
    try {
      const { prId } = await newPr();
      const codes: number[] = [];
      for (let i = 0; i < 7; i++) codes.push((await post(prId, limited)).statusCode);
      expect(codes.slice(0, 6)).toEqual([202, 202, 202, 202, 202, 202]);
      expect(codes[6]).toBe(429);
      await waitTerminal(prId, limited);
    } finally {
      await limited.close();
    }
  });

  // ------------------------------------------------------------------ AC-38
  it('AC-38 a non-UUID id answers 400 for GET and POST', async () => {
    expect((await get('not-a-uuid')).statusCode).toBe(400);
    expect((await post('not-a-uuid')).statusCode).toBe(400);
  });

  it('AC-38 an unknown PR id answers 404 for GET and POST and writes nothing', async () => {
    const ghost = randomUUID();
    const g = await get(ghost);
    expect(g.statusCode).toBe(404);
    const p = await post(ghost);
    expect(p.statusCode).toBe(404);
    expect(await rowOf(ghost)).toBeUndefined();
    expect((await jobsOf()).filter((j) => (j.payload as { prId?: string }).prId === ghost)).toHaveLength(0);
  });

  it('EC-35 (AC-38) a PR of another workspace answers 404 for GET and POST; no row, no job', async () => {
    const foreign = await createWorkspace(db());
    const { pr } = await createPr(db(), foreign.id, { files: [{ path: 'a.ts' }] });
    expect((await get(pr.id)).statusCode).toBe(404);
    expect((await post(pr.id)).statusCode).toBe(404);
    expect(await rowOf(pr.id)).toBeUndefined();
    expect((await jobsOf()).filter((j) => (j.payload as { prId?: string }).prId === pr.id)).toHaveLength(0);
    expect(llm.calls).toHaveLength(0);
  });
});
