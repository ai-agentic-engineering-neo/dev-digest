// Covers CiIngestService with in-memory ports:
// - AC-37: one installation throwing is reported, the others are ingested
// - AC-39: an automatic refresh within 30 s makes no Actions call, a manual one does
// - AC-26: state active / pr_open / pr_closed; Resolved 4: an active installation never reads the file
// - claim order: insertExternalRun throws -> the claim is released
import { describe, it, expect } from 'vitest';
import { CiIngestService } from '../src/modules/ci/ingest.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import type { CiStore, StoredInstallation } from '../src/modules/ci/ports.js';
import type { WorkflowRunMeta } from '../src/modules/ci/domain.js';
import { WORKFLOW_PATH } from '../src/modules/ci/constants.js';

const WS = 'ws1';
const NOW = new Date('2026-12-20T12:00:00Z');

const inst = (n: number, over: Partial<StoredInstallation> = {}): StoredInstallation => ({
  id: `i${n}`,
  agent_id: 'a1',
  repo: `acme/r${n}`,
  target_type: 'gha',
  installed_at: new Date('2026-12-01T00:00:00Z'),
  generator_version: 1,
  config_hash: 'h',
  pr_url: null,
  state: 'active',
  options: { post_as: 'github_review', triggers: ['opened'] },
  last_checked_at: null,
  ...over,
});

const run = (id: number, over: Partial<WorkflowRunMeta> = {}): WorkflowRunMeta => ({
  id,
  conclusion: 'success',
  html_url: `https://github.com/acme/r/actions/runs/${id}`,
  head_sha: 'abc',
  pr_number: 1,
  head_repo: 'acme/r1',
  event: 'pull_request',
  run_started_at: '2026-12-19T10:00:00Z',
  created_at: '2026-12-19T09:59:00Z',
  ...over,
});

const artifactText = JSON.stringify({
  findings_count: 1,
  critical: 1,
  warning: 0,
  suggestion: 0,
  blockers: 1,
  verdict: 'request_changes',
  cost_usd: 0.01,
  duration_ms: 1000,
  agent: 'A',
  version: '1',
  pr_number: 1,
});

function setup(installs: StoredInstallation[], opts: { insertThrows?: boolean; clock?: () => Date; runs?: WorkflowRunMeta[] } = {}) {
  const claimed = new Set<number>();
  const log = { released: [] as string[], linked: [] as string[], states: [] as string[], touched: [] as string[] };
  const store: Partial<CiStore> = {
    installationsForWorkspace: async () => installs,
    setInstallationState: async (id, state) => {
      log.states.push(`${id}:${state}`);
    },
    touchChecked: async (id) => {
      log.touched.push(id);
    },
    knownGithubRunIds: async (ids) => new Set(ids.filter((i) => claimed.has(i))),
    claimRun: async (v) => {
      if (claimed.has(v.fields.github_run_id)) return null;
      claimed.add(v.fields.github_run_id);
      return `c${v.fields.github_run_id}`;
    },
    linkRun: async (c) => {
      log.linked.push(c);
    },
    releaseRun: async (c) => {
      log.released.push(c);
    },
  };
  const gh = new MockGitHubClient({
    workflowRuns: opts.runs ?? [run(100), run(101)],
    artifacts: { 100: { id: 1, size_bytes: 10, expired: false }, 101: { id: 2, size_bytes: 10, expired: false } },
    artifactFiles: { 1: artifactText, 2: artifactText },
    files: { [`main:${WORKFLOW_PATH}`]: 'name: x' },
  });
  const failing = new Set<string>();
  const actions = {
    listCompletedWorkflowRuns: async (r: { owner: string; name: string }, f: string, l: number) => {
      if (failing.has(r.name)) throw new Error('boom');
      return gh.listCompletedWorkflowRuns(r, f, l);
    },
    findRunArtifact: gh.findRunArtifact.bind(gh),
    downloadArtifactFile: gh.downloadArtifactFile.bind(gh),
  };
  const svc = new CiIngestService({
    store: store as CiStore,
    repos: {
      findByFullName: async (_w, n) => ({
        id: n,
        workspace_id: WS,
        owner: 'acme',
        name: n.split('/')[1]!,
        full_name: n,
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
      list: async () => [],
    },
    agents: { getById: async () => undefined, list: async () => [] },
    pulls: { listForRepo: async () => [] },
    runs: {
      insertExternalRun: async () => {
        if (opts.insertThrows) throw new Error('db down');
        return { id: 'ar1' };
      },
    },
    github: async () => gh,
    actions: async () => actions,
    clock: opts.clock ?? (() => NOW),
  });
  return { svc, gh, log, failing };
}

describe('CiIngestService.refresh', () => {
  it('AC-37: reports the failing installation and still ingests the others', async () => {
    const { svc, failing } = setup([inst(1), inst(2), inst(3)]);
    failing.add('r2');
    const report = await svc.refresh(WS, { manual: true });
    expect(report.errors).toHaveLength(1);
    expect(report.errors[0]).toMatchObject({ installation_id: 'i2', repo: 'acme/r2' });
    // Run ids are global, so the first installation claims both and the third finds them known.
    expect(report.ingested).toBe(2);
  });

  it('AC-39: an automatic refresh 10 s after the last check calls nothing, a manual one does', async () => {
    const recent = inst(1, { last_checked_at: new Date(NOW.getTime() - 10_000) });
    const a = setup([recent]);
    const auto = await a.svc.refresh(WS, { manual: false });
    expect(auto).toMatchObject({ checked: 0, skipped: 1 });
    expect(a.gh.calls).toHaveLength(0);

    const m = setup([recent]);
    const manual = await m.svc.refresh(WS, { manual: true });
    expect(manual.checked).toBe(1);
    expect(m.gh.calls.some((c) => c.method === 'listCompletedWorkflowRuns')).toBe(true);
  });

  it.each([
    ['workflow on the default branch', { files: true, pr: false }, 'active'],
    ['open pull request', { files: false, pr: true }, 'pr_open'],
    ['nothing', { files: false, pr: false }, 'pr_closed'],
  ] as const)('AC-26: %s gives %s', async (_n, c, expected) => {
    const { svc, gh, log } = setup([inst(1, { state: 'pr_open' })]);
    if (!c.files) delete (gh as unknown as { opts: { files?: unknown } }).opts.files;
    if (c.pr) {
      await gh.openPullRequest({ owner: 'acme', name: 'r1' }, { title: 't', head: 'devdigest/ci', base: 'main', body: '' });
    }
    await svc.refresh(WS, { manual: true });
    expect(log.states).toEqual([`i1:${expected}`]);
  });

  it('Resolved 4: an active installation never reads the workflow file', async () => {
    const { svc, gh, log } = setup([inst(1)]);
    await svc.refresh(WS, { manual: true });
    expect(gh.calls.some((c) => c.method === 'getFileContent')).toBe(false);
    expect(log.touched).toEqual(['i1']);
  });

  it('skips a fork, forged-head or non-PR run before any artifact download', async () => {
    const runs = [
      run(200, { head_repo: 'evil/r1' }),
      run(201, { pr_number: null }),
      run(202, { event: 'workflow_run' }),
      run(100),
    ];
    const { svc, gh } = setup([inst(1)], { runs });
    const report = await svc.refresh(WS, { manual: true });
    expect(report.ingested).toBe(1);
    const downloads = gh.calls.filter((c) => c.method === 'findRunArtifact');
    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.args[1]).toBe(100);
  });

  it('claim order: a failing insert releases the claim and is reported', async () => {
    const { svc, log } = setup([inst(1)], { insertThrows: true });
    const report = await svc.refresh(WS, { manual: true });
    expect(log.released.sort()).toEqual(['c100', 'c101']);
    expect(log.linked).toEqual([]);
    expect(report.errors).toHaveLength(1);
  });
});
