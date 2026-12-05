import type { PullRef } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import type { PullsRepository } from './ports.js';

/** Narrow dependencies: only what these use cases call. Built in module.ts. */
export interface PullsServiceDeps {
  repo: PullsRepository;
}

/** Application ring: PR lookups that never call GitHub. */
export class PullsService {
  constructor(private readonly deps: PullsServiceDeps) {}

  /** An imported PR by its number in the repo. 404 when the repo or the PR is unknown here. */
  async getByNumber(workspaceId: string, repoId: string, number: number): Promise<PullRef> {
    const { repo } = this.deps;
    if (!(await repo.repoExists(workspaceId, repoId))) throw new NotFoundError('Repo not found');
    const pr = await repo.findByNumber(workspaceId, repoId, number);
    if (!pr) throw new NotFoundError('Pull request not found');
    return pr;
  }
}
