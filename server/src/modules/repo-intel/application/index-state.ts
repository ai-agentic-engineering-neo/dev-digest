import { NotFoundError } from '../../../kernel/errors.js';
import type { JobQueue } from '../../../kernel/ports.js';
import { RESYNC_JOB_KIND } from '../constants.js';
import type { IndexState } from '../types.js';
import type { IndexStateReader, RepoLookup } from './ports.js';

/**
 * Use cases behind `/repos/:id/index-state` and `/repos/:id/resync`. Both
 * check that the repo belongs to the caller's workspace before touching it,
 * because the repo-intel facade and job payloads are keyed by repo id alone.
 */
export class IndexStateUseCases {
  constructor(private deps: { repos: RepoLookup; reader: IndexStateReader; jobs: JobQueue }) {}

  async getIndexState(workspaceId: string, repoId: string): Promise<IndexState> {
    await this.assertOwned(workspaceId, repoId);
    return this.deps.reader.getIndexState(repoId);
  }

  /**
   * Enqueues a resync. Returns `jobId: null` when the enqueue fails (no handler,
   * DB hiccup): the route still answers 202 so the UI can keep polling.
   */
  async requestResync(workspaceId: string, repoId: string): Promise<{ jobId: string | null }> {
    await this.assertOwned(workspaceId, repoId);
    try {
      const job = await this.deps.jobs.enqueue(workspaceId, RESYNC_JOB_KIND, { repoId });
      return { jobId: job.id };
    } catch {
      return { jobId: null };
    }
  }

  private async assertOwned(workspaceId: string, repoId: string): Promise<void> {
    if (!(await this.deps.repos.exists(workspaceId, repoId))) throw new NotFoundError('Repo not found');
  }
}
