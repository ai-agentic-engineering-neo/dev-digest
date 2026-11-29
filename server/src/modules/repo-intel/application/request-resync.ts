import type { JobQueue } from '../../../kernel/ports.js';
import { RESYNC_JOB_KIND } from '../constants.js';
import { assertRepoOwned } from './assert-repo-owned.js';
import type { RepoLookup } from './ports.js';

/** Use case behind `POST /repos/:id/resync`. */
export class RequestResync {
  constructor(private readonly deps: { repos: RepoLookup; jobs: JobQueue }) {}

  /**
   * Enqueues a resync. Returns `jobId: null` when the enqueue fails (no handler,
   * DB hiccup): the route still answers 202 so the UI can keep polling.
   */
  async execute({
    workspaceId,
    repoId,
  }: {
    workspaceId: string;
    repoId: string;
  }): Promise<{ jobId: string | null }> {
    await assertRepoOwned(this.deps.repos, workspaceId, repoId);
    try {
      const job = await this.deps.jobs.enqueue(workspaceId, RESYNC_JOB_KIND, { repoId });
      return { jobId: job.id };
    } catch {
      return { jobId: null };
    }
  }
}
