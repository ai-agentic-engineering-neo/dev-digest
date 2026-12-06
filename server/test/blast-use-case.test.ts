/**
 * Blast application ring: `GetPrBlastRadius` over in-memory fakes of its ports. No DB, no Fastify,
 * no repo-intel. Port shapes follow the plan (step 6): `pulls.load(workspaceId, prId)` ->
 * `{ repoId, files } | null`, `index.getBlastRadius(repoId, files)` -> flat facade answer.
 */
import { describe, it, expect, vi } from 'vitest';
import { NotFoundError } from '../src/kernel/errors.js';
import { GetPrBlastRadius } from '../src/modules/blast/application/get-pr-blast-radius.js';
import type { BlastIndex, PullChangedFilesReader } from '../src/modules/blast/application/ports.js';
import type { FlatBlast } from '../src/modules/blast/domain/blast-map.js';

const WS = 'ws-1';
const PR = 'pr-1';
const REPO = 'repo-1';

const FLAT: FlatBlast = {
  changedSymbols: [{ file: 'src/helpers.ts', name: 'helper', kind: 'function' }],
  callers: [
    { file: 'src/a.ts', symbol: 'runA', viaSymbol: 'helper', line: 10, rank: 2 },
    { file: 'src/b.ts', symbol: 'runB', viaSymbol: 'helper', line: 20, rank: 1 },
  ],
  impactedEndpoints: ['GET /x'],
  factsByFile: { 'src/a.ts': { endpoints: ['GET /x'], crons: [] } },
  degraded: true,
  reason: 'index_partial',
  indexedSha: 'abc',
};

function setup(opts: { files?: string[]; flat?: FlatBlast } = {}) {
  const loads: Array<{ workspaceId: string; prId: string }> = [];
  const pulls: PullChangedFilesReader = {
    async load(workspaceId, prId) {
      loads.push({ workspaceId, prId });
      // The only PR that exists belongs to WS: any other workspace gets nothing.
      if (workspaceId !== WS || prId !== PR) return null;
      return { repoId: REPO, files: opts.files ?? ['src/helpers.ts'] };
    },
  };
  const getBlastRadius = vi.fn(async (_repoId: string, _files: string[]) => opts.flat ?? FLAT);
  const index: BlastIndex = { getBlastRadius };
  const info = vi.fn();
  const logger = { info, warn: vi.fn(), error: vi.fn() };
  const useCase = new GetPrBlastRadius({ pulls, index, logger });
  return { useCase, getBlastRadius, info, logger, loads };
}

describe('GetPrBlastRadius', () => {
  it('reads the facade exactly once with the PR repo and its changed files, and maps the answer', async () => {
    const { useCase, getBlastRadius } = setup({ files: ['src/helpers.ts', 'src/other.ts'] });

    const map = await useCase.execute({ workspaceId: WS, prId: PR });

    expect(getBlastRadius).toHaveBeenCalledTimes(1);
    expect(getBlastRadius).toHaveBeenCalledWith(REPO, ['src/helpers.ts', 'src/other.ts']);
    expect(map.downstream).toHaveLength(1);
    expect(map.downstream[0]!.symbol).toBe('helper');
    expect(map.downstream[0]!.callers.map((c) => `${c.file}:${c.line}`)).toEqual([
      'src/a.ts:10',
      'src/b.ts:20',
    ]);
    expect(map.degraded).toBe(true);
    expect(map.reason).toBe('index_partial');
    expect(map.indexedSha).toBe('abc');
  });

  it('answers NotFoundError for an unknown PR and for another workspace, without touching the facade', async () => {
    const { useCase, getBlastRadius, info } = setup();

    await expect(useCase.execute({ workspaceId: WS, prId: 'ghost' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(useCase.execute({ workspaceId: 'ws-other', prId: PR })).rejects.toMatchObject({
      code: 'not_found',
    });

    expect(getBlastRadius).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  it('scopes the PR lookup by the workspace it was given', async () => {
    const { useCase, loads } = setup();
    await useCase.execute({ workspaceId: WS, prId: PR });
    expect(loads).toEqual([{ workspaceId: WS, prId: PR }]);
  });

  it('logs exactly one line with counts, ids and the sha, and nothing else', async () => {
    const { useCase, info, logger } = setup({ files: ['src/helpers.ts', 'src/other.ts'] });

    await useCase.execute({ workspaceId: WS, prId: PR });

    expect(info).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(
      {
        prId: PR,
        repoId: REPO,
        changedFiles: 2,
        symbols: 1,
        callers: 2,
        degraded: true,
        reason: 'index_partial',
        indexedSha: 'abc',
      },
      'blast: read prebuilt repo-intel index',
    );
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('still calls the facade once with [] when the PR has no stored files', async () => {
    const { useCase, getBlastRadius, info } = setup({
      files: [],
      flat: { changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true, reason: 'no_data' },
    });

    const map = await useCase.execute({ workspaceId: WS, prId: PR });

    expect(getBlastRadius).toHaveBeenCalledTimes(1);
    expect(getBlastRadius).toHaveBeenCalledWith(REPO, []);
    expect(map.downstream).toEqual([]);
    expect(map.degraded).toBe(true);
    expect(map.reason).toBe('no_data');
    expect(info).toHaveBeenCalledTimes(1);
  });
});
