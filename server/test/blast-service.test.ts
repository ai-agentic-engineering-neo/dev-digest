/**
 * BlastService — hermetic application-layer test (OA-T1): in-memory fakes of the
 * ports plus MockGitHubClient. No DB, no UnitOfWork, no LLM dependency.
 */
import { describe, it, expect } from 'vitest';
import type { PrFileTouch } from '@devdigest/shared';
import { AppError, NotFoundError } from '../src/platform/errors.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import { BlastService } from '../src/modules/blast/service.js';
import { PRIOR_PRS_MAX_FILES, PRIOR_PRS_PER_FILE } from '../src/modules/blast/constants.js';
import type { BlastIndexReader, PrScopeReader } from '../src/modules/blast/ports.js';
import type { BlastIndexView, PrScope } from '../src/modules/blast/types.js';

const WS = 'ws-1';

function makePrs(files: PrScope['files']): PrScopeReader {
  return {
    async persistedDetail(ws, prId) {
      if (ws !== WS || prId !== 'pr-1') throw new NotFoundError('Pull request not found');
      return { detail: { number: 7, base: 'develop', files }, repo: { id: 'repo-1', owner: 'acme', name: 'api' } };
    },
  };
}

function makeIndex(view: Partial<BlastIndexView> = {}) {
  const calls: { repoId: string; files: string[] }[] = [];
  const reader: BlastIndexReader = {
    async getBlastRadius(repoId, files) {
      calls.push({ repoId, files });
      return { changedSymbols: [], callers: [], impactedEndpoints: [], degraded: false, ...view };
    },
  };
  return { reader, calls };
}

const LIMITS = { maxCallersPerSymbol: 20, maxDepth: 2 };

function build(opts: { files: PrScope['files']; gh?: MockGitHubClient | 'throw'; view?: Partial<BlastIndexView> }) {
  const index = makeIndex(opts.view);
  const logs: { obj: Record<string, unknown>; msg?: string }[] = [];
  const svc = new BlastService({
    prs: makePrs(opts.files),
    index: index.reader,
    github: async () => {
      if (opts.gh === 'throw' || !opts.gh) throw new Error('no token');
      return opts.gh;
    },
    limits: LIMITS,
    log: { info: (obj, msg) => logs.push({ obj: obj as Record<string, unknown>, msg }) },
  });
  return { svc, index, logs };
}

describe('BlastService.forPull', () => {
  it('reads the index exactly once with the unique changed paths and logs the index source', async () => {
    const { svc, index, logs } = build({
      files: [
        { path: 'src/a.ts', additions: 1, deletions: 0 },
        { path: 'src/b.ts', additions: 1, deletions: 0 },
        { path: 'src/a.ts', additions: 1, deletions: 0 },
      ],
      view: { degraded: true, reason: 'index_partial' },
    });
    const out = await svc.forPull(WS, 'pr-1');
    expect(index.calls).toEqual([{ repoId: 'repo-1', files: ['src/a.ts', 'src/b.ts'] }]);
    expect(out).toMatchObject({ degraded: true, reason: 'index_partial', max_depth: 2 });
    expect(logs).toHaveLength(1);
    expect(logs[0]!.obj).toMatchObject({ source: 'repo-intel-index', degraded: true, reason: 'index_partial' });
  });

  it('does not query the index for a PR without files', async () => {
    const { svc, index } = build({ files: [] });
    const out = await svc.forPull(WS, 'pr-1');
    expect(index.calls).toHaveLength(0);
    expect(out.stats.symbols).toBe(0);
    expect(out.degraded).toBe(false);
  });

  it('is workspace-scoped: a foreign workspace gets NotFoundError before any index read', async () => {
    const { svc, index } = build({ files: [{ path: 'a.ts', additions: 1, deletions: 0 }] });
    await expect(svc.forPull('other', 'pr-1')).rejects.toBeInstanceOf(NotFoundError);
    expect(index.calls).toHaveLength(0);
  });
});

describe('BlastService.priorPrs', () => {
  const touch = (number: number, path: string): PrFileTouch => ({
    number,
    title: `PR ${number}`,
    mergedAt: '2026-01-01T00:00:00Z',
    author: 'dev',
    path,
  });

  it('queries GitHub on the base branch with capped paths, and excludes the current PR', async () => {
    const files = Array.from({ length: PRIOR_PRS_MAX_FILES + 5 }, (_, i) => ({
      path: `src/f${String(i).padStart(2, '0')}.ts`,
      additions: i,
      deletions: 0,
    }));
    const gh = new MockGitHubClient({ priorPrs: [touch(7, 'src/f24.ts'), touch(3, 'src/f24.ts')] });
    const { svc } = build({ files, gh });
    const out = await svc.priorPrs(WS, 'pr-1');
    expect(gh.priorPrQueries).toHaveLength(1);
    const q = gh.priorPrQueries[0]!;
    expect(q.branch).toBe('develop');
    expect(q.paths).toHaveLength(PRIOR_PRS_MAX_FILES);
    expect(q.paths[0]).toBe('src/f24.ts'); // biggest churn first
    expect(q.perPath).toBe(PRIOR_PRS_PER_FILE);
    expect(out.history.map((h) => h.pr_number)).toEqual([3]);
  });

  it('fails with 400 github_unavailable when no GitHub client can be built', async () => {
    const { svc } = build({ files: [{ path: 'a.ts', additions: 1, deletions: 0 }], gh: 'throw' });
    const err = await svc.priorPrs(WS, 'pr-1').catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ code: 'github_unavailable', statusCode: 400 });
  });

  it('returns an empty history without touching GitHub when the PR has no files', async () => {
    const gh = new MockGitHubClient();
    const { svc } = build({ files: [], gh });
    await expect(svc.priorPrs(WS, 'pr-1')).resolves.toEqual({ history: [] });
    expect(gh.priorPrQueries).toHaveLength(0);
  });
});
