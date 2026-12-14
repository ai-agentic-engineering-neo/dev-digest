import { describe, it, expect, vi } from 'vitest';
import { EvalService } from '../src/modules/eval/service.js';
import { SkillEvalService } from '../src/modules/eval/skill-service.js';
import { AppError } from '../src/platform/errors.js';
import type { EvalRepository } from '../src/modules/eval/repository.js';
import type { EvalRunExecutor } from '../src/modules/eval/run-executor.js';
import type { FindingPreviewSource } from '../src/modules/eval/types.js';

const PATCH = '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';

function source(over: Partial<FindingPreviewSource> = {}, finding: Partial<FindingPreviewSource['finding']> = {}): FindingPreviewSource {
  return {
    finding: {
      id: 'f1', title: 'T', file: 'src/config.ts', startLine: 11, endLine: 11, severity: 'CRITICAL', category: 'security',
      acceptedAt: new Date(0), dismissedAt: null, reviewAgentId: 'a1', ...finding,
    },
    pull: { id: 'p1', title: 'PR', body: null },
    files: [{ path: 'src/config.ts', patch: PATCH }],
    agent: { id: 'a1', name: 'Agent' },
    existingCaseId: null,
    existingNames: [],
    ...over,
  };
}

const svc = (src: FindingPreviewSource | undefined) =>
  new EvalService(
    { loadFindingPreview: async () => src } as unknown as EvalRepository,
    {} as never,
    {} as unknown as EvalRunExecutor,
    () => new Date(0),
  );
const code = async (p: Promise<unknown>) => ((await p.catch((e) => e)) as { code?: string }).code;

describe('EvalService.preview guard order', () => {
  it('404 for an unknown finding', async () => {
    // No source row → not_found.
    expect(await code(svc(undefined).preview('ws', 'f1', 'pr'))).toBe('not_found');
  });

  it('checks acted-on before agent, existing case and patch', async () => {
    // A finding that is untouched AND has no agent reports the acted-on problem first.
    const s = source({ agent: null, existingCaseId: 'c1' }, { acceptedAt: null, reviewAgentId: null });
    expect(await code(svc(s).preview('ws', 'f1', 'pr'))).toBe('finding_not_acted_on');
  });

  it('checks agent before existing case', async () => {
    // No agent wins over an existing case.
    expect(await code(svc(source({ agent: null, existingCaseId: 'c1' }, { reviewAgentId: null })).preview('ws', 'f1', 'pr'))).toBe('finding_has_no_agent');
  });

  it('checks existing case before patch', async () => {
    // 409 even when the patch is missing too.
    expect(await code(svc(source({ existingCaseId: 'c1', files: [] })).preview('ws', 'f1', 'pr'))).toBe('eval_case_exists');
  });

  it('reports a missing patch last', async () => {
    // Everything else fine, no patch for the file.
    expect(await code(svc(source({ files: [{ path: 'src/config.ts', patch: null }] })).preview('ws', 'f1', 'pr'))).toBe('finding_file_has_no_patch');
  });
});

describe('EvalService.promote', () => {
  const P1 = 'prompt from the run';
  const runRow = (status: string) => ({ agentId: 'a1', status, agentVersion: 4, systemPrompt: P1 });
  const build = (run: unknown, result: unknown) => {
    const update = vi.fn(async () => result);
    const service = new EvalService(
      { getRunForPromote: async () => run } as unknown as EvalRepository,
      { updateSystemPromptIfVersion: update } as never,
      {} as unknown as EvalRunExecutor,
      () => new Date(0),
    );
    return { service, update };
  };
  const err = async (p: Promise<unknown>) => (await p.catch((e) => e)) as { code?: string; details?: unknown };

  it.each(['running', 'cancelled', 'failed'])('rejects a %s run with run_not_promotable', async (status) => {
    const { service, update } = build(runRow(status), { kind: 'updated', before: 1, after: 2 });
    // A non-finished run is a 422 and the agents repository is never touched.
    expect((await err(service.promote('ws', 'r1', 1))).code).toBe('run_not_promotable');
    expect(update).not.toHaveBeenCalled();
  });

  it('404s for a missing run', async () => {
    const { service, update } = build(undefined, { kind: 'updated', before: 1, after: 2 });
    // Unknown run, other workspace or deleted agent all surface as no row.
    expect((await err(service.promote('ws', 'r1', 1))).code).toBe('not_found');
    expect(update).not.toHaveBeenCalled();
  });

  it('passes the snapshot prompt and maps updated to the result', async () => {
    const { service, update } = build(runRow('partial'), { kind: 'updated', before: 5, after: 6 });
    const res = await service.promote('ws', 'r1', 5);
    // Prompt comes from the stored snapshot; restored_from is the run's agent version.
    expect(update).toHaveBeenCalledWith('ws', 'a1', 5, P1);
    expect(res).toEqual({ agent_id: 'a1', agent_version_before: 5, agent_version_after: 6, restored_from_version: 4 });
  });

  it('maps agent_changed, already_current and not_found', async () => {
    const changed = await err(build(runRow('succeeded'), { kind: 'agent_changed', currentVersion: 9 }).service.promote('ws', 'r1', 5));
    // 409 agent_changed carries the current version.
    expect(changed.code).toBe('agent_changed');
    expect(changed.details).toEqual({ current_version: 9 });
    // 409 already_current.
    expect((await err(build(runRow('succeeded'), { kind: 'already_current' }).service.promote('ws', 'r1', 5))).code).toBe('already_current');
    // Agent gone between the two reads: 404.
    expect((await err(build(runRow('succeeded'), { kind: 'not_found' }).service.promote('ws', 'r1', 5))).code).toBe('not_found');
  });
});

// ---- SkillEvalService ------------------------------------------------------

const SKILL = { id: 's1', name: 'test-skill', description: 'sd', version: 4, body: 'SKILL BODY' };
const HOST = { id: 'a1', name: 'Host', version: 7, systemPrompt: 'HOST PROMPT', provider: 'openai' as const, model: 'm1', strategy: 'single-pass' };
const SKILL_DIFF = 'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n const a = 1;\n+doThing();\n const b = 2;';
const caseRec = (id: string, name: string) => ({
  id, agentId: null, skillId: 's1', name, status: 'confirmed' as const, inputDiff: SKILL_DIFF, inputFiles: ['src/a.ts'],
  prMeta: { title: 'T', description: null }, expectations: [{ kind: 'must_find' as const, file: 'src/a.ts', start_line: 2, end_line: 2 }],
  sourceFindingId: null, notes: null, createdAt: new Date(0), updatedAt: new Date(0),
});

function skillSvc(repoOver: Record<string, unknown> = {}, over: { skill?: unknown; host?: unknown } = {}) {
  const execute = vi.fn(async () => undefined);
  const insertRun = vi.fn(async () => 'run-1');
  const repo = {
    withTx: async (fn: (tx: unknown) => unknown) => fn({}),
    confirmedCases: async () => [caseRec('c1', 'one')],
    datasetVersion: async () => 3,
    insertRun,
    ...repoOver,
  } as unknown as EvalRepository;
  const service = new SkillEvalService(
    repo,
    async () => ('skill' in over ? (over.skill as typeof SKILL | undefined) : SKILL),
    async () => ('host' in over ? (over.host as typeof HOST | undefined) : HOST),
    async () => [{ id: 'a1', name: 'Host' }],
    { execute } as unknown as EvalRunExecutor,
    () => new Date(0),
  );
  return { service, execute, insertRun };
}

describe('SkillEvalService.startRun', () => {
  it('freezes the host prompt, the skill under test and the host identity, then executes', async () => {
    const { service, execute, insertRun } = skillSvc();
    const res = await service.startRun('ws', 's1', 'a1', 2);
    // 202 shape, one run inserted for the skill owner, executor started with its id.
    expect(res).toEqual({ run_id: 'run-1', status: 'running' });
    expect(execute).toHaveBeenCalledWith('run-1');
    const rec = (insertRun.mock.calls[0] as unknown[])[0] as {
      owner: unknown; hostAgentId: string; trials: number; datasetVersion: number; agentVersion: number;
      snapshot: { system_prompt: string; skills: { name: string; body: string }[]; host: unknown; cases: unknown[] };
    };
    expect(rec.owner).toEqual({ kind: 'skill', skillId: 's1' });
    expect([rec.hostAgentId, rec.trials, rec.datasetVersion, rec.agentVersion]).toEqual(['a1', 2, 3, 7]);
    expect(rec.snapshot.system_prompt).toBe('HOST PROMPT');
    expect(rec.snapshot.skills).toEqual([SKILL]);
    expect(rec.snapshot.host).toEqual({ id: 'a1', name: 'Host', version: 7 });
    expect(rec.snapshot.cases).toHaveLength(1);
  });

  it('is 404 for an unknown skill and an unknown host, in that order', async () => {
    // Skill is checked first; neither starts a run.
    const a = skillSvc({}, { skill: undefined, host: undefined });
    expect(await code(a.service.startRun('ws', 's1', 'a1', 1))).toBe('not_found');
    const b = skillSvc({}, { host: undefined });
    expect(await code(b.service.startRun('ws', 's1', 'a1', 1))).toBe('not_found');
    expect(a.execute).not.toHaveBeenCalled();
    expect(b.insertRun).not.toHaveBeenCalled();
  });

  it('is 422 no_eval_cases when the skill has no cases', async () => {
    // Nothing is inserted or executed.
    const { service, execute, insertRun } = skillSvc({ confirmedCases: async () => [] });
    expect(await code(service.startRun('ws', 's1', 'a1', 1))).toBe('no_eval_cases');
    expect(insertRun).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('passes a 409 from the repository through and never executes', async () => {
    // eval_run_in_progress comes from the partial unique index.
    const { service, execute } = skillSvc({
      insertRun: async () => {
        throw new AppError('eval_run_in_progress', 'x', 409, { run_id: 'r0' });
      },
    });
    expect(await code(service.startRun('ws', 's1', 'a1', 1))).toBe('eval_run_in_progress');
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('SkillEvalService cases and import', () => {
  const body = (content: unknown) => ({ files: [{ name: 'x.case.json', content: JSON.stringify(content) }], replace: [] as string[] });
  const fileCase = (name: string, title = 'T') => ({
    schema_version: 1, name, pr_meta: { title, description: null }, diff: SKILL_DIFF,
    expectations: [{ kind: 'must_find', file: 'src/a.ts', start_line: 2, end_line: 2 }],
  });

  it('rejects a source_finding_id on a skill case', async () => {
    // Skill cases never come from findings.
    const { service } = skillSvc();
    const err = (await service
      .createCase('ws', 's1', { name: 'n', input_diff: SKILL_DIFF, pr_meta: { title: 't', description: null }, expectations: caseRec('x', 'y').expectations, source_finding_id: '11111111-1111-4111-8111-111111111111' })
      .catch((e) => e)) as { code: string; details: { field: string } };
    expect([err.code, err.details.field]).toEqual(['invalid_case', 'source_finding_id']);
  });

  it('creates a confirmed skill-owned case and bumps the skill dataset', async () => {
    // One insert with skillId set and agentId null, then one version bump for the skill owner.
    const insertCase = vi.fn(async (r: never) => ({ ...caseRec('c9', 'n'), ...(r as object) }));
    const bump = vi.fn(async () => 4);
    const { service } = skillSvc({ insertCase, bumpDatasetVersion: bump });
    const dto = await service.createCase('ws', 's1', { name: 'n', input_diff: SKILL_DIFF, pr_meta: { title: 't', description: null }, expectations: caseRec('x', 'y').expectations });
    expect(dto).toMatchObject({ skill_id: 's1', agent_id: null, status: 'confirmed' });
    expect(bump).toHaveBeenCalledWith('ws', { kind: 'skill', skillId: 's1' }, expect.anything());
  });

  it('previews without persisting and applies new/changed only with replace, bumping once', async () => {
    // Existing "same" stays, "changed" is replaced only when named, "new" is inserted; one dataset bump.
    const existing = [caseRec('c1', 'same-one'), { ...caseRec('c2', 'chg'), prMeta: { title: 'Old', description: null } }];
    const importCases = vi.fn(async (_tx: unknown, _ws: string, _sk: string, ins: unknown[], rep: unknown[]) => ({ saved: ins.length, replaced: rep.length, skipped: 0 }));
    const bump = vi.fn(async () => 1);
    const { service } = skillSvc({ listSkillCases: async () => existing, importCases, bumpDatasetVersion: bump, datasetVersion: async () => 5 });
    const content = [fileCase('same-one'), fileCase('chg', 'New'), fileCase('fresh'), { ...fileCase('bad'), diff: '' }];

    const preview = await service.previewImport('ws', 's1', body(content));
    // Preview classifies and writes nothing.
    expect(preview.items.map((i) => i.status)).toEqual(['same', 'changed', 'new', 'invalid']);
    expect(importCases).not.toHaveBeenCalled();

    const res = await service.importCases('ws', 's1', { ...body(content), replace: ['chg'] });
    // new=1 saved, chg replaced, same skipped, bad invalid.
    expect(res).toEqual({ saved: 1, replaced: 1, skipped: 1, invalid: 1, dataset_version: 5 });
    expect(bump).toHaveBeenCalledTimes(1);

    const none = await service.importCases('ws', 's1', body([fileCase('same-one')]));
    // Nothing saved: no extra bump.
    expect(none).toMatchObject({ saved: 0, replaced: 0, skipped: 1 });
    expect(bump).toHaveBeenCalledTimes(1);
  });

  it('exports cases ordered by name without evals-only fields', async () => {
    // Export is sorted and carries schema_version 1 only.
    const { service } = skillSvc({ listSkillCases: async () => [caseRec('c2', 'b'), caseRec('c1', 'a')] });
    const out = await service.exportCases('ws', 's1');
    expect(out.map((c) => c.name)).toEqual(['a', 'b']);
    expect(out[0]).toMatchObject({ schema_version: 1 });
    expect(out[0]).not.toHaveProperty('practices');
  });
});

describe('SkillEvalService.overview', () => {
  const run = (id: string, status: string) => ({
    id, workspaceId: 'ws', agentId: 'a1', agentName: 'Host', status, reason: null, startedAt: new Date(0), finishedAt: null,
    agentVersion: 7, provider: 'openai', model: 'm1', strategy: 'single-pass', skills: [], datasetVersion: 1, caseCount: 1, trials: 1,
    progressCompleted: 0, progressTotal: 1, metrics: null, costUsd: null, costPartial: false,
    skillId: 's1', skill: { id: 's1', name: 'test-skill', version: 4 }, hostDeleted: false,
  });

  it('assembles latest, previous, running, recent runs, linked agents and the default host', async () => {
    // The two newest finished runs are latest/previous; the running one is separate; Host is linked.
    const { service } = skillSvc({
      datasetVersion: async () => 2,
      skillFinishedRuns: async () => [run('r2', 'succeeded'), run('r1', 'partial')],
      skillRuns: async () => [run('r3', 'running'), run('r2', 'succeeded'), run('r1', 'partial')],
      linkedAgentIds: async () => ['a1'],
    });
    const o = await service.overview('ws', 's1');
    expect([o.latest?.id, o.previous?.id, o.running?.id]).toEqual(['r2', 'r1', 'r3']);
    expect(o.recent_runs).toHaveLength(3);
    expect(o).toMatchObject({ dataset_version: 2, linked_agent_ids: ['a1'], default_host_agent_id: 'a1' });
    expect(o.latest).toMatchObject({ host_deleted: false, skill: { name: 'test-skill' } });
  });
});
