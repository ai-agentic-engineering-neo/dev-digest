import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { count } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { FakeLlm } from './helpers/eval-fakes.js';
import { caseBody, createAgent, makeEvalApp, seedFinding, CASE_DIFF } from './helpers/eval-it.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[eval-cases] Docker not available — skipping integration tests.');
}

const RANDOM = '00000000-0000-4000-8000-000000000001';

d('eval cases', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    workspaceId = (await seed(pg.handle.db)).workspaceId;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const caseCount = async () => (await pg.handle.db.select({ n: count() }).from(t.evalCases))[0]!.n;

  it('AC-1/AC-2/AC-3/AC-4: drafts from findings write nothing and refuse untriaged or agentless ones', async () => {
    const app = await makeEvalApp(pg.handle.db);
    const agentId = await createAgent(app, 'draft agent');
    const before = await caseCount();

    const acceptedId = await seedFinding(pg.handle.db, workspaceId, agentId, 'accepted');
    const ok = await app.inject({ method: 'POST', url: `/findings/${acceptedId}/eval-case-draft` });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({
      kind: 'must_find',
      status: 'active',
      owner_id: agentId,
      source_finding_id: acceptedId,
      input_meta: { title: 'PR title', body: 'PR body' },
      expected_output: [{ file: 'src/a.ts', start_line: 11, end_line: 11 }],
    });
    expect(ok.json().input_diff).toContain('+++ b/src/a.ts');

    const dismissedId = await seedFinding(pg.handle.db, workspaceId, agentId, 'dismissed');
    const dismissed = await app.inject({ method: 'POST', url: `/findings/${dismissedId}/eval-case-draft` });
    expect(dismissed.json()).toMatchObject({ kind: 'must_not_flag', status: 'draft' });

    const noneId = await seedFinding(pg.handle.db, workspaceId, agentId, 'none');
    const untriaged = await app.inject({ method: 'POST', url: `/findings/${noneId}/eval-case-draft` });
    expect(untriaged.statusCode).toBe(409);
    expect(untriaged.json().error.code).toBe('finding_not_triaged');

    const orphanId = await seedFinding(pg.handle.db, workspaceId, null, 'accepted');
    const orphan = await app.inject({ method: 'POST', url: `/findings/${orphanId}/eval-case-draft` });
    expect(orphan.json().error.code).toBe('finding_has_no_agent');

    expect(await caseCount()).toBe(before);
  });

  it('AC-6/AC-7: create gives version 1; a second draft for the same finding is 409 with the case id', async () => {
    const app = await makeEvalApp(pg.handle.db);
    const agentId = await createAgent(app, 'create agent');
    const findingId = await seedFinding(pg.handle.db, workspaceId, agentId, 'accepted');
    const created = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/eval-cases`,
      payload: caseBody('from finding', { source_finding_id: findingId }),
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ version: 1, status: 'active', last_result: null });

    const again = await app.inject({ method: 'POST', url: `/findings/${findingId}/eval-case-draft` });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toMatchObject({
      code: 'eval_case_exists',
      details: { case_id: created.json().id, owner_id: agentId },
    });
  });

  it('AC-9: a manual two-file diff is stored as given', async () => {
    const app = await makeEvalApp(pg.handle.db);
    const agentId = await createAgent(app, 'manual agent');
    const diff = `${CASE_DIFF}${CASE_DIFF.replaceAll('src/a.ts', 'src/b.ts')}`;
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/eval-cases`,
      payload: caseBody('two files', {
        input_diff: diff,
        expected_output: [
          { file: 'src/a.ts', start_line: 11 },
          { file: 'src/b.ts', start_line: 12 },
        ],
      }),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().input_diff).toBe(diff);
  });

  it('AC-13: malformed expectations are 422 validation_error', async () => {
    const app = await makeEvalApp(pg.handle.db);
    const agentId = await createAgent(app, 'validation agent');
    const bad = [
      [],
      [{ file: 'src/a.ts', start_line: 0 }],
      [{ file: '', start_line: 1 }],
      [{ file: 'src/a.ts', start_line: 12, end_line: 11 }],
    ];
    for (const expected_output of bad) {
      const res = await app.inject({
        method: 'POST',
        url: `/agents/${agentId}/eval-cases`,
        payload: caseBody('bad', { expected_output }),
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('validation_error');
    }
  });

  it('AC-10/AC-12: a bad diff or an expectation outside it is 422 with the code', async () => {
    const app = await makeEvalApp(pg.handle.db);
    const agentId = await createAgent(app, 'codes agent');
    const noDiff = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/eval-cases`,
      payload: caseBody('x', { input_diff: 'nope' }),
    });
    expect(noDiff.json().error.code).toBe('invalid_diff');
    const outside = await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/eval-cases`,
      payload: caseBody('x', { expected_output: [{ file: 'src/a.ts', start_line: 99 }] }),
    });
    expect(outside.json().error).toMatchObject({ code: 'expectation_not_in_diff', details: { index: 0 } });
  });

  it('AC-14: PATCH bumps the version and GET shows it', async () => {
    const app = await makeEvalApp(pg.handle.db);
    const agentId = await createAgent(app, 'patch agent');
    const created = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-cases`, payload: caseBody('p') });
    const id = created.json().id as string;
    const patched = await app.inject({ method: 'PATCH', url: `/eval-cases/${id}`, payload: { name: 'renamed' } });
    expect(patched.statusCode).toBe(200);
    expect(patched.json()).toMatchObject({ version: 2, name: 'renamed' });
    const list = await app.inject({ method: 'GET', url: `/agents/${agentId}/eval-cases` });
    expect(list.json()[0]).toMatchObject({ id, version: 2 });
  });

  it('AC-16: last_result shows the latest result of a case that ran, null for one that did not', async () => {
    const app = await makeEvalApp(pg.handle.db, new FakeLlm());
    const agentId = await createAgent(app, 'last result agent');
    const ran = (await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-cases`, payload: caseBody('ran') })).json();
    await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-cases`, payload: caseBody('never', { status: 'draft' }) });
    const run = await app.inject({ method: 'POST', url: `/eval-cases/${ran.id}/run` });
    expect(run.statusCode).toBe(202);
    for (let i = 0; i < 100; i++) {
      const r = await app.inject({ method: 'GET', url: `/eval-runs/${run.json().id}` });
      if (r.json().status !== 'running') break;
      await new Promise((res) => setTimeout(res, 50));
    }
    const list = (await app.inject({ method: 'GET', url: `/agents/${agentId}/eval-cases` })).json() as {
      name: string;
      last_result: { status: string; run_scope: string } | null;
    }[];
    expect(list.find((c) => c.name === 'ran')?.last_result).toMatchObject({ status: 'pass', run_scope: 'case' });
    expect(list.find((c) => c.name === 'never')?.last_result).toBeNull();
  });

  it('AC-38: unknown ids are 404 on every route family', async () => {
    const app = await makeEvalApp(pg.handle.db);
    const probes: [string, string, unknown?][] = [
      ['POST', `/findings/${RANDOM}/eval-case-draft`],
      ['GET', `/agents/${RANDOM}/eval-cases`],
      ['POST', `/agents/${RANDOM}/eval-cases`, caseBody('x')],
      ['PATCH', `/eval-cases/${RANDOM}`, { name: 'y' }],
      ['DELETE', `/eval-cases/${RANDOM}`],
      ['POST', `/eval-cases/${RANDOM}/run`],
      ['POST', `/agents/${RANDOM}/eval-runs`],
      ['GET', `/agents/${RANDOM}/eval-runs`],
      ['GET', `/eval-runs/${RANDOM}`],
      ['GET', `/evals/agents/${RANDOM}`],
    ];
    for (const [method, url, payload] of probes) {
      const res = await app.inject({ method: method as 'GET', url, ...(payload ? { payload } : {}) });
      expect(res.statusCode, `${method} ${url}`).toBe(404);
    }
  });

  it('AC-57: migrations are applied and the list and dashboard routes answer 2xx', async () => {
    const app = await makeEvalApp(pg.handle.db);
    const agentId = await createAgent(app, 'boot agent');
    expect((await app.inject({ method: 'GET', url: `/agents/${agentId}/eval-cases` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/evals/dashboard' })).statusCode).toBe(200);
  });
});
