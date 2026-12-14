import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { randomUUID } from 'node:crypto';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const PATCH = '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';
const DIFF = `diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n${PATCH}`;
const REVIEW = {
  verdict: 'request_changes',
  summary: 's',
  score: 40,
  findings: [
    {
      id: 'f1',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'r',
      confidence: 0.9,
      kind: 'finding',
    },
    {
      id: 'f2',
      severity: 'WARNING',
      category: 'bug',
      title: 'Phantom',
      file: 'src/config.ts',
      start_line: 999,
      end_line: 999,
      rationale: 'r',
      confidence: 0.5,
      kind: 'finding',
    },
  ],
};
const CASE_BODY = (name: string, extra: object = {}) => ({
  name,
  input_diff: DIFF,
  pr_meta: { title: 'Add config', description: 'desc' },
  expectations: [{ kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11 }],
  ...extra,
});

d('eval pipeline (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let app: FastifyInstance;
  let seq = 0;

  const db = () => pg.handle.db;
  const build = (structured: unknown = REVIEW) =>
    buildApp({
      config: config(),
      db: db(),
      overrides: {
        // Hermetic: no real keys, whatever the developer has in ~/.devdigest/secrets.json.
        secrets: { get: async () => undefined } as never,
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: new MockLLMProvider('openai', { structured }) },
      },
    });

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await build();
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function newAgent(over: object = {}) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name: `Eval Agent ${seq++}`, provider: 'openai', model: 'gpt-4.1', system_prompt: 'sec', ...over },
    });
    return res.json() as { id: string };
  }

  /** A PR with one patched file and one finding (accepted / dismissed / untouched). */
  async function newFinding(agentId: string | null, state: 'accepted' | 'dismissed' | 'none', patch: string | null = PATCH) {
    const name = `repo-${seq++}`;
    const [repo] = await db().insert(t.repos).values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` }).returning();
    const [pr] = await db()
      .insert(t.pullRequests)
      .values({ workspaceId, repoId: repo!.id, number: 1, title: 'Add config', author: 'a', branch: 'b', base: 'main', headSha: 'abc', body: 'PR body' })
      .returning();
    await db().insert(t.prFiles).values({ prId: pr!.id, path: 'src/config.ts', additions: 1, deletions: 0, patch });
    const [review] = await db().insert(t.reviews).values({ workspaceId, prId: pr!.id, agentId, kind: 'review' }).returning();
    const [finding] = await db()
      .insert(t.findings)
      .values({
        reviewId: review!.id,
        file: 'src/config.ts',
        startLine: 11,
        endLine: 11,
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe key',
        rationale: 'r',
        confidence: 0.9,
        ...(state === 'accepted' ? { acceptedAt: new Date() } : {}),
        ...(state === 'dismissed' ? { dismissedAt: new Date() } : {}),
      })
      .returning();
    return { pr: pr!, finding: finding! };
  }

  const datasetVersion = async (agentId: string) =>
    (await db().select().from(t.evalDatasets).where(eq(t.evalDatasets.agentId, agentId)))[0]?.version ?? 0;
  const caseCount = async (agentId: string) =>
    (await db().select().from(t.evalCases).where(eq(t.evalCases.agentId, agentId))).length;

  async function waitRun(id: string, ms = 8000) {
    const end = Date.now() + ms;
    for (;;) {
      const body = (await app.inject({ method: 'GET', url: `/eval-runs/${id}` })).json();
      if (body.status !== 'running' || Date.now() > end) return body;
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  it('previews an accepted finding as must_find and writes nothing (AC-01)', async () => {
    const agent = await newAgent();
    const { finding } = await newFinding(agent.id, 'accepted');
    const res = await app.inject({ method: 'GET', url: `/findings/${finding.id}/eval-case/preview` });
    // 200 with a must_find expectation, the frozen diff and PR meta; nothing persisted.
    expect(res.statusCode).toBe(200);
    const p = res.json();
    expect(p.status).toBe('confirmed');
    expect(p.expectations[0]).toMatchObject({ kind: 'must_find', file: 'src/config.ts', start_line: 11 });
    expect(p.input_diff).toContain('stripeKey');
    expect(p.pr_meta).toEqual({ title: 'Add config', description: 'PR body' });
    expect(p.suggested_name).toBe('hardcoded-stripe-key');
    expect(await caseCount(agent.id)).toBe(0);
  });

  it('previews a dismissed finding as a draft must_not_flag (AC-02)', async () => {
    const agent = await newAgent();
    const { finding } = await newFinding(agent.id, 'dismissed');
    const p = (await app.inject({ method: 'GET', url: `/findings/${finding.id}/eval-case/preview` })).json();
    // Draft with must_not_flag.
    expect(p.status).toBe('draft');
    expect(p.expectations[0].kind).toBe('must_not_flag');
  });

  it('rejects previews that cannot be turned into a case (AC-06, AC-07, AC-09, AC-10)', async () => {
    const agent = await newAgent();
    const none = await newFinding(agent.id, 'none');
    const noAgent = await newFinding(null, 'accepted');
    const noPatch = await newFinding(agent.id, 'accepted', null);
    const get = (id: string) => app.inject({ method: 'GET', url: `/findings/${id}/eval-case/preview` });
    // Not acted on → 422; no agent → 422; unknown → 404; no patch → 422, each with its code.
    expect((await get(none.finding.id)).json().error.code).toBe('finding_not_acted_on');
    expect((await get(noAgent.finding.id)).json().error.code).toBe('finding_has_no_agent');
    expect((await get(randomUUID())).statusCode).toBe(404);
    expect((await get(noPatch.finding.id)).json().error.code).toBe('finding_file_has_no_patch');
  });

  it('saves from an accepted finding: confirmed, linked, owned, version bumped; second save → 409 (AC-03, AC-08, AC-20)', async () => {
    const agent = await newAgent();
    const { pr, finding } = await newFinding(agent.id, 'accepted');
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/eval-cases`,
      payload: CASE_BODY('from-finding', { source_finding_id: finding.id }),
    });
    // Created confirmed with the link and owner; dataset version is 1.
    expect(res.statusCode).toBe(201);
    const c = res.json();
    expect(c).toMatchObject({ status: 'confirmed', agent_id: agent.id, source_finding_id: finding.id });
    expect(await datasetVersion(agent.id)).toBe(1);

    // Preview now reports the existing case (409 + id); the PR links endpoint lists it.
    const again = await app.inject({ method: 'GET', url: `/findings/${finding.id}/eval-case/preview` });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.details.case_id).toBe(c.id);
    const links = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/eval-case-links` })).json();
    expect(links.links).toEqual([{ finding_id: finding.id, case_id: c.id }]);
  });

  it('saves from a dismissed finding as draft without bumping; confirming bumps (AC-04, AC-05, AC-20, AC-21)', async () => {
    const agent = await newAgent();
    const { finding } = await newFinding(agent.id, 'dismissed');
    const c = (
      await app.inject({
        method: 'POST',
        url: `/agents/${agent.id}/eval-cases`,
        payload: CASE_BODY('draft-case', { source_finding_id: finding.id }),
      })
    ).json();
    // Draft; version unchanged; editing the draft does not bump either.
    expect(c.status).toBe('draft');
    expect(await datasetVersion(agent.id)).toBe(0);
    await app.inject({ method: 'PATCH', url: `/eval-cases/${c.id}`, payload: { name: 'draft-renamed' } });
    expect(await datasetVersion(agent.id)).toBe(0);
    // A draft is left out of runs.
    expect((await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} })).json().error.code).toBe('no_eval_cases');
    // Confirm → confirmed and version 1.
    const confirmed = (await app.inject({ method: 'PATCH', url: `/eval-cases/${c.id}`, payload: { status: 'confirmed' } })).json();
    expect(confirmed.status).toBe('confirmed');
    expect(await datasetVersion(agent.id)).toBe(1);
  });

  it('validates manual cases and enforces unique names (AC-14, AC-17, AC-18)', async () => {
    const agent = await newAgent();
    const post = (body: object) => app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: body });
    expect((await post(CASE_BODY('ok'))).statusCode).toBe(201);
    // Duplicate name → 409.
    const dup = await post(CASE_BODY('ok'));
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('eval_case_name_taken');
    // File not in the diff → 422 naming the field.
    const bad = await post(CASE_BODY('bad', { expectations: [{ kind: 'must_find', file: 'nope.ts', start_line: 1, end_line: 1 }] }));
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.details.field).toBe('expectations[0].file');
    // Range touching no new-side line → 422.
    const off = await post(CASE_BODY('off', { expectations: [{ kind: 'must_find', file: 'src/config.ts', start_line: 500, end_line: 501 }] }));
    expect(off.json().error.code).toBe('invalid_case');
    // Whole-diff "expect no findings" is accepted.
    expect((await post(CASE_BODY('none', { expectations: [{ kind: 'must_not_flag', scope: 'whole_diff' }] }))).statusCode).toBe(201);
  });

  it('caps the frozen diff at 1,500 changed lines on preview and save (AC-11, AC-74)', async () => {
    const agent = await newAgent();
    const big = `@@ -1,0 +1,1600 @@\n${Array.from({ length: 1600 }, (_, i) => `+line ${i}`).join('\n')}`;
    const { finding } = await newFinding(agent.id, 'accepted', big);
    const p = (await app.inject({ method: 'GET', url: `/findings/${finding.id}/eval-case/preview` })).json();
    // Flagged too large; scope=file is still too large → 422.
    expect(p.too_large).toBe(true);
    expect((await app.inject({ method: 'GET', url: `/findings/${finding.id}/eval-case/preview?scope=file` })).json().error.code).toBe('case_diff_too_large');
    const bigDiff = `diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n${big}`;
    const save = await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/eval-cases`,
      payload: CASE_BODY('big', { input_diff: bigDiff, expectations: [{ kind: 'must_find', file: 'src/config.ts', start_line: 5, end_line: 5 }] }),
    });
    expect(save.statusCode).toBe(422);
    expect(save.json().error.code).toBe('case_diff_too_large');
  });

  it('runs an eval: frozen snapshot, metrics, progress, history and compare (AC-22, AC-34, AC-41..45, AC-55, AC-73)', async () => {
    const agent = await newAgent({ enabled: false }); // a disabled agent still runs (AC-26)
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: CASE_BODY('hit') });
    await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/eval-cases`,
      payload: CASE_BODY('miss', { expectations: [{ kind: 'must_find', file: 'src/config.ts', start_line: 10, end_line: 10 }, { kind: 'must_not_flag', file: 'src/config.ts', start_line: 11, end_line: 11 }] }),
    });
    const started = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: { trials: 2 } });
    expect(started.statusCode).toBe(202);
    const run = await waitRun(started.json().run_id);
    // 2 cases x 2 trials; the grounded finding on line 11 satisfies "hit"; the phantom line-999 finding is an invalid citation.
    expect(run.status).toBe('succeeded');
    expect(run.trials).toBe(2);
    expect(run.case_count).toBe(2);
    expect(run.progress).toEqual({ completed: 4, total: 4 });
    expect(run.dataset_version).toBe(2);
    expect(run.metrics.invalid_citations).toBe(4);
    expect(run.metrics.cases_passed).toBe(1);
    expect(run.metrics.cases_scored).toBe(2);
    expect(run.metrics.recall).toBe(0.5);
    expect(run.metrics.grounding_pass_rate).toBe(0.5);
    expect(run.results.map((r: { case_name: string; status: string; trials_passed: number }) => [r.case_name, r.status, r.trials_passed])).toEqual([
      ['hit', 'passed', 2],
      ['miss', 'failed', 0],
    ]);

    // A second run; history shows both, newest first, with the trend; last_result is filled on the cases.
    const second = await waitRun((await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} })).json().run_id);
    const page = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-runs` })).json();
    expect(page.runs.map((r: { id: string }) => r.id)).toEqual([second.id, run.id]);
    expect(page.trend).toHaveLength(2);
    const cases = (await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-cases` })).json();
    expect(cases.find((c: { name: string }) => c.name === 'hit').last_result.status).toBe('passed');

    // Compare: same agent finished runs ok; a run of another agent → 422.
    const cmp = await app.inject({ method: 'GET', url: `/eval-runs/compare?a=${run.id}&b=${second.id}` });
    expect(cmp.statusCode).toBe(200);
    expect(cmp.json().same_dataset).toBe(true);
    const other = await newAgent();
    await app.inject({ method: 'POST', url: `/agents/${other.id}/eval-cases`, payload: CASE_BODY('x') });
    const otherRun = await waitRun((await app.inject({ method: 'POST', url: `/agents/${other.id}/eval-runs`, payload: {} })).json().run_id);
    expect((await app.inject({ method: 'GET', url: `/eval-runs/compare?a=${run.id}&b=${otherRun.id}` })).json().error.code).toBe('compare_invalid');

    // Deleting a case keeps the past run's frozen copy (AC-19).
    const hit = cases.find((c: { name: string }) => c.name === 'hit');
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${hit.id}` })).statusCode).toBe(200);
    const after = (await app.inject({ method: 'GET', url: `/eval-runs/${run.id}` })).json();
    expect(after.results.map((r: { case_name: string }) => r.case_name)).toContain('hit');

    // Dashboard lists the agent with its latest run.
    const dash = (await app.inject({ method: 'GET', url: '/eval/dashboard' })).json();
    expect(dash.agents.find((a: { agent_id: string }) => a.agent_id === agent.id).latest.id).toBe(second.id);
    expect(dash.recent_runs.length).toBeLessThanOrEqual(20);
  });

  it('rejects a second run while one is running, cancels it, and 404s on unknown ids (AC-24, AC-25, AC-30)', async () => {
    const agent = await newAgent();
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: CASE_BODY('c') });
    // Build the app BEFORE inserting the in-flight row: the boot reaper would otherwise fail it.
    const [row] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId,
        agentId: agent.id,
        status: 'running',
        datasetVersion: 1,
        caseCount: 1,
        agentVersion: 1,
        provider: 'openai',
        model: 'gpt-4.1',
        strategy: 'single-pass',
        snapshot: { system_prompt: 'x', skills: [], cases: [] },
      })
      .returning();
    const dup = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} });
    // 409 with the running run's id.
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.details.run_id).toBe(row!.id);
    // Cancel → cancelled and left out of the trend.
    expect((await app.inject({ method: 'POST', url: `/eval-runs/${row!.id}/cancel` })).statusCode).toBe(200);
    const cancelled = (await app.inject({ method: 'GET', url: `/eval-runs/${row!.id}` })).json();
    expect(cancelled.status).toBe('cancelled');
    expect((await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-runs` })).json().trend).toEqual([]);
    // Unknown agent / run → 404.
    expect((await app.inject({ method: 'POST', url: `/agents/${randomUUID()}/eval-runs`, payload: {} })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/eval-runs/${randomUUID()}/cancel` })).statusCode).toBe(404);
  });

  it('runs all eligible agents and reports skipped ones (AC-37, AC-23)', async () => {
    const withCases = await newAgent();
    await app.inject({ method: 'POST', url: `/agents/${withCases.id}/eval-cases`, payload: CASE_BODY('c') });
    const res = await app.inject({ method: 'POST', url: '/eval-runs/run-all', payload: {} });
    // 202; the agent with cases started, agents without cases skipped with the reason.
    expect(res.statusCode).toBe(202);
    const body = res.json();
    const started = body.started.find((s: { agent_id: string }) => s.agent_id === withCases.id);
    expect(started).toBeDefined();
    expect(body.skipped.every((s: { reason: string }) => ['no_eval_cases', 'eval_run_in_progress'].includes(s.reason))).toBe(true);
    expect((await waitRun(started.run_id)).status).toBe('succeeded');
  });

  it('fails a run with missing_api_key without executing any case (AC-32)', async () => {
    const agent = await newAgent({ provider: 'anthropic' }); // no anthropic key / mock in this app
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: CASE_BODY('c') });
    const run = await waitRun((await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} })).json().run_id);
    // Failed with the reason; no result rows.
    expect(run).toMatchObject({ status: 'failed', reason: 'missing_api_key' });
    expect(run.results).toEqual([]);
  });

  it('reaps runs left running at the next boot (AC-33)', async () => {
    const agent = await newAgent();
    const [row] = await db()
      .insert(t.evalRuns)
      .values({ workspaceId, agentId: agent.id, status: 'running', datasetVersion: 0, caseCount: 0, agentVersion: 1, provider: 'openai', model: 'm', strategy: 'single-pass', snapshot: { system_prompt: '', skills: [], cases: [] } })
      .returning();
    const rebooted = await build();
    const run = (await rebooted.inject({ method: 'GET', url: `/eval-runs/${row!.id}` })).json();
    await rebooted.close();
    // The new process marks it failed / interrupted.
    expect(run).toMatchObject({ status: 'failed', reason: 'interrupted' });
  });

  it('keeps cases when the PR is deleted, clears the link when the finding is deleted, cascades on agent delete (AC-12, AC-64, REQ-79)', async () => {
    const agent = await newAgent();
    const { pr, finding } = await newFinding(agent.id, 'accepted');
    const c = (await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: CASE_BODY('keep', { source_finding_id: finding.id }) })).json();
    await waitRun((await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs`, payload: {} })).json().run_id);

    await db().delete(t.pullRequests).where(eq(t.pullRequests.id, pr.id));
    const kept = (await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json();
    // PR (and with it review + finding) deleted: input unchanged, only the link is cleared.
    expect(kept.input_diff).toBe(DIFF);
    expect(kept.source_finding_id).toBeNull();

    const del = await app.inject({ method: 'DELETE', url: `/agents/${agent.id}` });
    // Agent deleted: its cases and runs are gone.
    expect(del.statusCode).toBeLessThan(300);
    expect(await caseCount(agent.id)).toBe(0);
    expect((await db().select().from(t.evalRuns).where(eq(t.evalRuns.agentId, agent.id))).length).toBe(0);
  });

  it('scopes every id to the workspace (AC-61)', async () => {
    const [other] = await db().insert(t.workspaces).values({ name: `other-${seq++}` }).returning();
    const [foreign] = await db()
      .insert(t.agents)
      .values({ workspaceId: other!.id, name: 'Foreign', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    const [fcase] = await db()
      .insert(t.evalCases)
      .values({ workspaceId: other!.id, agentId: foreign!.id, name: 'f', status: 'confirmed', inputDiff: DIFF, inputMeta: { title: 't', description: null }, expectedOutput: [{ kind: 'must_not_flag', scope: 'whole_diff' }] })
      .returning();
    // Another workspace's agent, case and run answer 404 from the default workspace.
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${fcase!.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: `/eval-cases/${fcase!.id}`, payload: { name: 'x' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${fcase!.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/agents/${foreign!.id}/eval-cases` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/agents/${foreign!.id}/eval-runs`, payload: {} })).statusCode).toBe(404);
  });
});
