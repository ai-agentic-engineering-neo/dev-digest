import type { PrDetail } from '@devdigest/shared';
import type { FindingAnchor } from './types.js';

/**
 * Read-only view of a persisted PR (the pulls facade). Throws `NotFoundError`
 * when the PR is unknown or outside the workspace.
 */
export interface PrFilesReader {
  persistedDetail(workspaceId: string, prId: string): Promise<{ detail: Pick<PrDetail, 'files'> }>;
}

/** Location anchors of every finding of every review of a PR. */
export interface FindingAnchorReader {
  findingAnchorsForPull(prId: string): Promise<FindingAnchor[]>;
}
