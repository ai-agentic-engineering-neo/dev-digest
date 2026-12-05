import { describe, it, expect } from 'vitest';
import { BlastService } from '../src/modules/blast/service.js';
import type { BlastIntel, BlastPulls } from '../src/modules/blast/ports.js';
import type { BlastResultLike } from '../src/modules/blast/domain.js';
import { NotFoundError } from '../src/platform/errors.js';

const PR = { id: 'pr-1', repoId: 'repo-1', number: 7 };

function setup(paths: string[], known = true) {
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
  return { service: new BlastService({ pulls, intel }), calls };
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
