// Covers: AC-5, AC-6, AC-8 (cases); AC-19, AC-20, AC-23, AC-24, AC-25, AC-26, AC-27, AC-31, AC-47 (runs)
import { describe, it, expect } from 'vitest';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { ConflictError, NotConfiguredError } from '../src/platform/errors.js';
import { EvalService } from '../src/modules/eval/service.js';
import {
  DIFF,
  FakeCaseStore,
  FakeLlm,
  FakeRunStore,
  WS,
  makeAgent,
  makeCase,
  makeDeps,
  makeFinding,
  triagedFinding,
} from './helpers/eval-fakes.js';

const service = (deps: ReturnType<typeof makeDeps>) => new EvalService({ ...deps, parseDiff: parseUnifiedDiff });

const input = {
  name: 'manual',
  kind: 'must_find' as const,
  input_diff: DIFF,
  input_meta: { title: 't', body: '' },
  expected_output: [{ file: 'src/a.ts', start_line: 11 }],
};

describe('cases', () => {
  const finding = { finding: triagedFinding(), agentId: 'agent-1', prId: 'pr-1' };

  it('AC-5: a PR file without a stored patch is 409 diff_unavailable', async () => {
    const deps = makeDeps({
      findings: { findingForEvalDraft: async () => finding },
      pulls: {
        getById: async () => ({ title: 'T', body: null }),
        filesAndCommits: async () => ({ files: [{ path: 'src/a.ts', additions: 1, deletions: 0, patch: null }] }),
      },
    });
    await expect(service(deps).draftFromFinding(WS, finding.finding.id)).rejects.toMatchObject({
      code: 'diff_unavailable',
      statusCode: 409,
    });
  });

  it('AC-6: an existing case for the finding is 409 eval_case_exists with case_id and owner_id', async () => {
    const cases = new FakeCaseStore();
    cases.bySource.set(finding.finding.id, { id: 'case-9', owner_id: 'agent-1' });
    const deps = makeDeps({ cases, findings: { findingForEvalDraft: async () => finding } });
    await expect(service(deps).draftFromFinding(WS, finding.finding.id)).rejects.toMatchObject({
      code: 'eval_case_exists',
      details: { case_id: 'case-9', owner_id: 'agent-1' },
    });
  });

  it('AC-8: a case from a dismissed finding is stored as draft whatever the body says', async () => {
    const dismissed = { ...finding, finding: triagedFinding({ accepted_at: null, dismissed_at: '2026-01-02T00:00:00Z' }) };
    const deps = makeDeps({ findings: { findingForEvalDraft: async () => dismissed } });
    const created = await service(deps).createCase(WS, 'agent-1', {
      ...input,
      status: 'active',
      source_finding_id: dismissed.finding.id,
    });
    expect(created.status).toBe('draft');
  });

  it('AC-12: an expectation outside the diff is 422 with its index', async () => {
    await expect(
      service(makeDeps()).createCase(WS, 'agent-1', {
        ...input,
        expected_output: [...input.expected_output, { file: 'src/a.ts', start_line: 99 }],
      }),
    ).rejects.toMatchObject({ code: 'expectation_not_in_diff', details: { index: 1 } });
  });
});

describe('runs', () => {
  const cases = (n: number) => Array.from({ length: n }, (_, i) => makeCase(`c${i + 1}`));

  it('AC-19: a case edited and deleted mid-run is still scored against its frozen copy', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const store = new FakeCaseStore(cases(1));
    const runs = new FakeRunStore();
    const svc = service(makeDeps({ cases: store, runs, llm: new FakeLlm({ gate }) }));
    const { completion } = await svc.startSuiteRun(WS, 'agent-1');
    store.rows.set('c1', makeCase('c1', { expected_output: [{ file: 'src/a.ts', start_line: 12 }], version: 2 }));
    store.rows.delete('c1');
    release();
    await completion;
    expect(runs.started[0]!.frozen[0]!.expected_output).toEqual([{ file: 'src/a.ts', start_line: 11 }]);
    expect(runs.results[0]!.result.status).toBe('pass');
  });

  it('AC-20: the prompt is the snapshot prompt and diff only, with no case name and no repo context', async () => {
    const llm = new FakeLlm();
    const store = new FakeCaseStore([makeCase('c1', { name: 'SECRET-CASE-NAME', notes: 'SECRET-NOTES' })]);
    const { completion } = await service(makeDeps({ cases: store, llm })).startSuiteRun(WS, 'agent-1');
    await completion;
    const req = llm.requests[0]!;
    const all = req.messages.map((m) => String(m.content)).join('\n');
    expect(String(req.messages[0]!.content).startsWith('You are a reviewer.')).toBe(true);
    expect(all).not.toContain('SECRET-CASE-NAME');
    expect(all).not.toContain('SECRET-NOTES');
    for (const heading of ['Repo skeleton', 'Project context', 'Callers of changed symbols', 'PR intent', 'Relevant memory']) {
      expect(all).not.toContain(`## ${heading}`);
    }
    expect(all).toContain('## Diff to review');
  });

  it('AC-23: more than 50 active cases is 409 too_many_eval_cases and calls no model', async () => {
    const llm = new FakeLlm();
    const runs = new FakeRunStore();
    const svc = service(makeDeps({ cases: new FakeCaseStore(cases(51)), runs, llm }));
    await expect(svc.startSuiteRun(WS, 'agent-1')).rejects.toMatchObject({ code: 'too_many_eval_cases' });
    expect(llm.requests).toHaveLength(0);
    expect(runs.started).toHaveLength(0);
  });

  it('AC-24: a running run blocks suite and case starts', async () => {
    const runs = new FakeRunStore();
    runs.running = true;
    const svc = service(makeDeps({ cases: new FakeCaseStore(cases(1)), runs }));
    await expect(svc.startSuiteRun(WS, 'agent-1')).rejects.toBeInstanceOf(ConflictError);
    await expect(svc.startCaseRun(WS, 'c1')).rejects.toMatchObject({ code: 'eval_run_in_progress' });
  });

  it('AC-25: a missing provider key is 409 not_configured and stores no run', async () => {
    const runs = new FakeRunStore();
    const deps = makeDeps({ cases: new FakeCaseStore(cases(1)), runs });
    deps.llm = async () => {
      throw new NotConfiguredError('no key');
    };
    await expect(service(deps).startSuiteRun(WS, 'agent-1')).rejects.toMatchObject({ code: 'not_configured' });
    expect(runs.started).toHaveLength(0);
  });

  it('AC-26: one failing case is an error result; the run is done and scores the rest', async () => {
    const runs = new FakeRunStore();
    const llm = new FakeLlm({ failOn: (n) => n === 2 });
    const { completion } = await service(makeDeps({ cases: new FakeCaseStore(cases(3)), runs, llm })).startSuiteRun(
      WS,
      'agent-1',
    );
    await completion;
    expect(runs.results.map((r) => r.result.status)).toEqual(['pass', 'error', 'pass']);
    const fin = runs.finished[0]!.values;
    expect(fin.status).toBe('done');
    expect(fin.metrics).toMatchObject({ cases_scored: 2, cases_errored: 1 });
  });

  it('AC-27: every case failing makes the run failed', async () => {
    const runs = new FakeRunStore();
    const llm = new FakeLlm({ failOn: () => true });
    const { completion } = await service(makeDeps({ cases: new FakeCaseStore(cases(2)), runs, llm })).startSuiteRun(
      WS,
      'agent-1',
    );
    await completion;
    expect(runs.finished[0]!.values).toMatchObject({ status: 'failed', error: 'all_cases_failed', metrics: null });
  });

  it('AC-31: run-all starts the agent that can and skips the others with their reason', async () => {
    const agents = [
      makeAgent({ id: 'a1', name: 'A1' }),
      makeAgent({ id: 'a2', name: 'A2' }),
      makeAgent({ id: 'a3', name: 'A3' }),
    ];
    const store = new FakeCaseStore([makeCase('c1', { owner_id: 'a1' }), makeCase('c3', { owner_id: 'a3' })]);
    const runs = new FakeRunStore();
    const origHas = runs.hasRunning.bind(runs);
    runs.hasRunning = async (agentId?: string) => (agentId === 'a3' ? true : origHas());
    const res = await service(makeDeps({ agents, cases: store, runs })).runAll(WS);
    expect(res.started.map((r) => r.agent_id)).toEqual(['a1']);
    expect(res.skipped).toEqual([
      { agent_id: 'a2', agent_name: 'A2', reason: 'no_eval_cases' },
      { agent_id: 'a3', agent_name: 'A3', reason: 'eval_run_in_progress' },
    ]);
  });

  it('AC-47: one review call per scored case, and scoring needs no provider', async () => {
    const llm = new FakeLlm({ findings: () => [makeFinding('src/a.ts', 11), makeFinding('src/a.ts', 999)] });
    const runs = new FakeRunStore();
    const { completion } = await service(makeDeps({ cases: new FakeCaseStore(cases(8)), runs, llm })).startSuiteRun(
      WS,
      'agent-1',
    );
    await completion;
    expect(llm.requests).toHaveLength(8);
    expect(runs.finished[0]!.values.metrics).toMatchObject({ cases_scored: 8, invalid_citations: 8 });
  });
});
