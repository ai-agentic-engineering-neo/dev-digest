import { describe, it, expect } from 'vitest';
import { GetIndexState } from '../src/modules/repo-intel/application/get-index-state.js';
import { RequestResync } from '../src/modules/repo-intel/application/request-resync.js';
import { NotFoundError } from '../src/kernel/errors.js';
import type { IndexState } from '../src/modules/repo-intel/types.js';
import type { RepoLookup } from '../src/modules/repo-intel/application/ports.js';

/** Application ring: in-memory fakes, no Postgres, no buildApp. */
function setup(opts: { owned: boolean; enqueueFails?: boolean }) {
  const enqueued: unknown[] = [];
  const reads: string[] = [];
  const repos: RepoLookup = {
    exists: async (ws, id) => opts.owned && ws === 'ws1' && id === 'r1',
  };
  const getIndexState = new GetIndexState({
    repos,
    reader: {
      getIndexState: async (repoId) => {
        reads.push(repoId);
        return { status: 'ready' } as unknown as IndexState;
      },
    },
  });
  const requestResync = new RequestResync({
    repos,
    jobs: {
      enqueue: async (ws, kind, payload) => {
        if (opts.enqueueFails) throw new Error('no handler');
        enqueued.push({ ws, kind, payload });
        return { id: 'job-1' };
      },
    },
  });
  return { getIndexState, requestResync, enqueued, reads };
}

describe('index-state use cases', () => {
  it('reads index state for a repo in the workspace', async () => {
    const { getIndexState, reads } = setup({ owned: true });
    await expect(getIndexState.execute({ workspaceId: 'ws1', repoId: 'r1' })).resolves.toEqual({ status: 'ready' });
    expect(reads).toEqual(['r1']);
  });

  it('404s for a repo outside the workspace and never reads it', async () => {
    const { getIndexState, reads } = setup({ owned: false });
    await expect(getIndexState.execute({ workspaceId: 'ws1', repoId: 'r1' })).rejects.toBeInstanceOf(NotFoundError);
    expect(reads).toEqual([]);
  });

  it('enqueues a resync only for an owned repo', async () => {
    const owned = setup({ owned: true });
    await expect(owned.requestResync.execute({ workspaceId: 'ws1', repoId: 'r1' })).resolves.toEqual({ jobId: 'job-1' });
    expect(owned.enqueued).toEqual([{ ws: 'ws1', kind: 'repo-intel-resync', payload: { repoId: 'r1' } }]);

    const foreign = setup({ owned: false });
    await expect(foreign.requestResync.execute({ workspaceId: 'ws1', repoId: 'r1' })).rejects.toBeInstanceOf(NotFoundError);
    expect(foreign.enqueued).toEqual([]);
  });

  it('returns jobId null when the enqueue fails (degraded 202 path)', async () => {
    const { requestResync } = setup({ owned: true, enqueueFails: true });
    await expect(requestResync.execute({ workspaceId: 'ws1', repoId: 'r1' })).resolves.toEqual({ jobId: null });
  });
});
