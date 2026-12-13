import { describe, it, expect } from 'vitest';
import type { PriorEntry } from '@devdigest/shared';
import { BlastService } from '../src/modules/blast/service.js';
import type { BlastIntel, BlastPulls, BlastRepos, PriorPrSource } from '../src/modules/blast/ports.js';
import type { BlastResultLike } from '../src/modules/blast/domain.js';
import { ExternalServiceError, NotFoundError } from '../src/platform/errors.js';

const PR = { id: 'pr-1', repoId: 'repo-1', number: 7 };

function setup(paths: string[], known = true, prior: PriorPrSource['listPullsTouchingFiles'] = async () => []) {
  const calls: { repoId: string; files: string[] }[] = [];
  const result: BlastResultLike = {
    changedSymbols: [{ name: 'f', file: 'a.ts', kind: 'function' }],
    callers: [{ file: 'b.ts', symbol: 'g', viaSymbol: 'f', line: 4, rank: 1 }],
  };
  const pulls: BlastPulls = {
    getById: async () => (known ? PR : undefined),
    filesAndCommits: async () => ({ files: paths.map((path) => ({ path })) }),
  };
  const intel: BlastIntel = {
    getBlastRadius: async (repoId, files) => {
      calls.push({ repoId, files });
      return result;
    },
  };
  const repos: BlastRepos = { getById: async () => ({ owner: 'acme', name: 'api' }) };
  const github = { resolved: 0, priorCalls: [] as unknown[][] };
  const service = new BlastService({
    pulls,
    intel,
    repos,
    github: async () => {
      github.resolved++;
      return {
        listPullsTouchingFiles: async (...args: Parameters<PriorPrSource['listPullsTouchingFiles']>) => {
          github.priorCalls.push(args);
          return prior(...args);
        },
      };
    },
  });
  return { service, calls, github };
}

describe('BlastService.forPull', () => {
  it('calls the facade once with the PR paths and maps the result', async () => {
    const { service, calls } = setup(['a.ts', 'c.ts']);
    const out = await service.forPull('ws', PR.id);
    expect(calls).toEqual([{ repoId: 'repo-1', files: ['a.ts', 'c.ts'] }]);
    expect(out.downstream[0]!.callers).toEqual([{ name: 'g', file: 'b.ts', line: 4 }]);
  });

  it('throws NotFoundError for an unknown PR', async () => {
    const { service } = setup([], false);
    await expect(service.forPull('ws', 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('answers degraded no_data without calling the facade when no files are stored', async () => {
    const { service, calls } = setup([]);
    const out = await service.forPull('ws', PR.id);
    expect(out.degraded).toBe(true);
    expect(out.reason).toBe('no_data');
    expect(calls).toHaveLength(0);
  });
});

describe('BlastService.priorFor', () => {
  const ENTRY: PriorEntry = { number: 3, title: 't', author: 'a', merged_at: null, url: 'u', files: ['a.ts'] };

  it('does not resolve GitHub when the PR has no stored files', async () => {
    const { service, github } = setup([]);
    expect(await service.priorFor('ws', PR.id)).toEqual({ items: [] });
    expect(github.resolved).toBe(0);
  });

  it('passes the repo, paths, current number and limit, and returns the items', async () => {
    const { service, github } = setup(['a.ts'], true, async () => [ENTRY]);
    expect(await service.priorFor('ws', PR.id)).toEqual({ items: [ENTRY] });
    expect(github.priorCalls).toEqual([[{ owner: 'acme', name: 'api' }, ['a.ts'], { excludeNumber: 7, limit: 5 }]]);
  });

  it('turns a plain adapter failure into ExternalServiceError', async () => {
    const { service } = setup(['a.ts'], true, async () => {
      throw new Error('boom');
    });
    await expect(service.priorFor('ws', PR.id)).rejects.toBeInstanceOf(ExternalServiceError);
  });
});
