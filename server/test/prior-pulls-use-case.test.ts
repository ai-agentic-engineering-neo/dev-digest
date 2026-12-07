/**
 * Blast application ring: `GetPrPriorPulls` over in-memory fakes of its ports. No DB, no Fastify,
 * no GitHub. Port shapes follow the plan C (step 5): `pulls.load(workspaceId, prId)` ->
 * `{ repoId, owner, name, number, base, files } | null`, `source.list({ owner, name }, ref, paths,
 * perFile)` -> `FileHistory[]`; `execute({ workspaceId, prId })` -> `PriorPull[]`.
 */
import { describe, it, expect, vi } from 'vitest';
import { NotFoundError } from '../src/kernel/errors.js';
import { GetPrPriorPulls } from '../src/modules/blast/application/get-pr-prior-pulls.js';
import type { PriorPullsSource, PullHistoryContextReader } from '../src/modules/blast/application/ports.js';
import {
  COMMITS_PER_FILE,
  MAX_HISTORY_FILES,
  type FileHistory,
} from '../src/modules/blast/domain/prior-pulls.js';

const WS = 'ws-1';
const PR = 'pr-1';
const REPO = 'repo-1';

function setup(opts: { files?: string[]; history?: FileHistory[] } = {}) {
  const loads: Array<{ workspaceId: string; prId: string }> = [];
  const pulls: PullHistoryContextReader = {
    async load(workspaceId, prId) {
      loads.push({ workspaceId, prId });
      if (workspaceId !== WS || prId !== PR) return null;
      return {
        repoId: REPO,
        owner: 'acme',
        name: 'blast',
        number: 7,
        base: 'main',
        files: opts.files ?? ['src/b.ts', 'src/a.ts'],
      };
    },
  };
  const list = vi.fn(async (..._args: Parameters<PriorPullsSource['list']>) => opts.history ?? []);
  const source: PriorPullsSource = { list };
  const info = vi.fn();
  const logger = { info, warn: vi.fn(), error: vi.fn() };
  const useCase = new GetPrPriorPulls({ pulls, source, logger });
  return { useCase, list, info, logger, loads };
}

describe('GetPrPriorPulls', () => {
  it('answers NotFoundError for an unknown PR and for another workspace, without calling the source', async () => {
    const { useCase, list, info } = setup();

    await expect(useCase.execute({ workspaceId: WS, prId: 'ghost' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(useCase.execute({ workspaceId: 'ws-other', prId: PR })).rejects.toMatchObject({
      code: 'not_found',
    });

    expect(list).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  it('scopes the PR lookup by the workspace it was given', async () => {
    const { useCase, loads } = setup();
    await useCase.execute({ workspaceId: WS, prId: PR });
    expect(loads).toEqual([{ workspaceId: WS, prId: PR }]);
  });

  it('answers [] for a PR without stored files and never calls the source', async () => {
    const { useCase, list } = setup({ files: [] });

    const result = await useCase.execute({ workspaceId: WS, prId: PR });

    expect(result).toEqual([]);
    expect(list).not.toHaveBeenCalled();
  });

  it('calls the source exactly once with the base branch, the sorted paths and COMMITS_PER_FILE', async () => {
    const { useCase, list } = setup();

    await useCase.execute({ workspaceId: WS, prId: PR });

    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(
      { owner: 'acme', name: 'blast' },
      'main',
      ['src/a.ts', 'src/b.ts'],
      COMMITS_PER_FILE,
    );
  });

  it('sends only the first MAX_HISTORY_FILES paths in alphabetical order', async () => {
    const files = Array.from({ length: MAX_HISTORY_FILES + 4 }, (_, i) => `src/f${String(i).padStart(2, '0')}.ts`)
      .reverse();
    const { useCase, list } = setup({ files });

    await useCase.execute({ workspaceId: WS, prId: PR });

    expect(list).toHaveBeenCalledTimes(1);
    expect(list.mock.calls[0]![2]).toEqual([...files].sort().slice(0, MAX_HISTORY_FILES));
  });

  it('merges the source answer: merged PRs only, the current PR left out', async () => {
    const { useCase } = setup({
      history: [
        {
          path: 'src/a.ts',
          pulls: [
            { number: 3, title: 'Fix limiter', author: 'alice', mergedAt: '2026-03-01T00:00:00Z' },
            { number: 7, title: 'This PR', author: 'dev', mergedAt: '2026-03-02T00:00:00Z' },
            { number: 5, title: 'Never merged', author: 'bob', mergedAt: null },
          ],
        },
        {
          path: 'src/b.ts',
          pulls: [{ number: 3, title: 'Fix limiter', author: 'alice', mergedAt: '2026-03-01T00:00:00Z' }],
        },
      ],
    });

    const result = await useCase.execute({ workspaceId: WS, prId: PR });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      number: 3,
      title: 'Fix limiter',
      author: 'alice',
      mergedAt: '2026-03-01T00:00:00Z',
      filesOverlap: ['src/a.ts', 'src/b.ts'],
    });
  });

  it('logs exactly one line with ids and counts, and no PR titles', async () => {
    const { useCase, info, logger } = setup({
      history: [
        {
          path: 'src/a.ts',
          pulls: [{ number: 3, title: 'Secret-looking title', author: 'alice', mergedAt: '2026-03-01T00:00:00Z' }],
        },
      ],
    });

    await useCase.execute({ workspaceId: WS, prId: PR });

    expect(info).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(
      { prId: PR, repoId: REPO, files: 2, prs: 1 },
      'blast: prior PRs read from GitHub',
    );
    expect(JSON.stringify(info.mock.calls)).not.toContain('Secret-looking title');
    expect(JSON.stringify(info.mock.calls)).not.toContain('alice');
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('lets a source failure through unchanged and logs no success line', async () => {
    const { useCase, list, info } = setup();
    const boom = new Error('source down');
    list.mockRejectedValueOnce(boom);

    await expect(useCase.execute({ workspaceId: WS, prId: PR })).rejects.toBe(boom);
    expect(info).not.toHaveBeenCalled();
  });
});
