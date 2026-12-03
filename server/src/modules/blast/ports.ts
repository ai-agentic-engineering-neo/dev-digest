import type { PrFileTouch, RepoRef } from '@devdigest/shared';
import type { BlastIndexView, PrScope } from './types.js';

/**
 * Read-only view of a persisted PR (the pulls facade). Throws `NotFoundError`
 * when the PR is unknown or outside the workspace.
 */
export interface PrScopeReader {
  persistedDetail(
    workspaceId: string,
    prId: string,
  ): Promise<{ detail: PrScope; repo: RepoRef & { id: string } }>;
}

/** The repo-intel facade as blast sees it (served from the persistent index). */
export interface BlastIndexReader {
  getBlastRadius(repoId: string, changedFiles: string[]): Promise<BlastIndexView>;
}

/** The slice of the GitHub port the prior-PRs use case needs. */
export interface PriorPrsSource {
  listMergedPullsTouching(
    repo: RepoRef,
    branch: string,
    paths: string[],
    perPath: number,
  ): Promise<PrFileTouch[]>;
}
