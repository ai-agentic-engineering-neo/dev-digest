import type { IndexState } from '../types.js';

/** Workspace ownership check for a repo, provided by the repos module facade. */
export interface RepoLookup {
  exists(workspaceId: string, repoId: string): Promise<boolean>;
}

/** Index-state read, provided by the repo-intel facade (or a test double). */
export interface IndexStateReader {
  getIndexState(repoId: string): Promise<IndexState>;
}
