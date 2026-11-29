import { describe, it, expect } from 'vitest';
import { IndexStateUseCases } from '../src/modules/repo-intel/application/index-state.js';
import { NotFoundError } from '../src/kernel/errors.js';
import type { IndexState } from '../src/modules/repo-intel/types.js';

/** Application ring: in-memory fakes, no Postgres, no buildApp. */
function setup(opts: { owned: boolean; enqueueFails?: boolean }) {
  const enqueued: unknown[] = [];
  const reads: string[] = [];
  const useCases = new IndexStateUseCases({
    repos: { exists: async (ws, id) => opts.owned && ws === 'ws1' && id === 'r1' },
    reader: {
      getIndexState: async (repoId) => {
        reads.push(repoId);
        return { status: 'ready' } as unknown as IndexState;
      },
    },
    jobs: {
      enqueue: async (ws, kind, payload) => {
        if (opts.enqueueFails) throw new Error('no handler');
        enqueued.push({ ws, kind, payload });
        return { id: 'job-1' };
      },
    },
  });
  return { useCases, enqueued, reads };
}

describe('IndexStateUseCases', () => {
  it('reads index state for a repo in the workspace', async () => {
    const { useCases, reads } = setup({ owned: true });
    await expect(useCases.getIndexState('ws1', 'r1')).resolves.toEqual({ status: 'ready' });
    expect(reads).toEqual(['r1']);
  });

  it('404s for a repo outside the workspace and never reads it', async () => {
    const { useCases, reads } = setup({ owned: false });
    await expect(useCases.getIndexState('ws1', 'r1')).rejects.toBeInstanceOf(NotFoundError);
    expect(reads).toEqual([]);
  });

  it('enqueues a resync only for an owned repo', async () => {
    const owned = setup({ owned: true });
    await expect(owned.useCases.requestResync('ws1', 'r1')).resolves.toEqual({ jobId: 'job-1' });
    expect(owned.enqueued).toEqual([{ ws: 'ws1', kind: 'repo-intel-resync', payload: { repoId: 'r1' } }]);

    const foreign = setup({ owned: false });
    await expect(foreign.useCases.requestResync('ws1', 'r1')).rejects.toBeInstanceOf(NotFoundError);
    expect(foreign.enqueued).toEqual([]);
  });

  it('returns jobId null when the enqueue fails (degraded 202 path)', async () => {
    const { useCases } = setup({ owned: true, enqueueFails: true });
    await expect(useCases.requestResync('ws1', 'r1')).resolves.toEqual({ jobId: null });
  });
});
