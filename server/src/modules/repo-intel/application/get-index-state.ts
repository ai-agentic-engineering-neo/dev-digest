import type { IndexState } from '../types.js';
import { assertRepoOwned } from './assert-repo-owned.js';
import type { IndexStateReader, RepoLookup } from './ports.js';

/** Use case behind `GET /repos/:id/index-state`. */
export class GetIndexState {
  constructor(private readonly deps: { repos: RepoLookup; reader: IndexStateReader }) {}

  async execute({ workspaceId, repoId }: { workspaceId: string; repoId: string }): Promise<IndexState> {
    await assertRepoOwned(this.deps.repos, workspaceId, repoId);
    return this.deps.reader.getIndexState(repoId);
  }
}
