import type { RepoRef } from '@devdigest/shared';
import type { IndexView, RepoCoordsView } from './types.js';

/** Repo lookup (the pulls facade). Throws `NotFoundError` outside the workspace. */
export interface RepoLookup {
  repoCoords(workspaceId: string, repoId: string): Promise<RepoCoordsView>;
}

/** Read side of the repo-intel facade. */
export interface ConventionIndexReader {
  getIndexState(repoId: string): Promise<IndexView>;
  getConventionSamples(repoId: string, n: number): Promise<string[]>;
}

/** Clone file access (the `GitClient` port, structurally). */
export interface ConventionFileSource {
  listFiles(repo: RepoRef, patterns: string[]): Promise<{ path: string; bytes: number }[]>;
  readFile(repo: RepoRef, path: string): Promise<string>;
}
