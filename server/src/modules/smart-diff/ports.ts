import type { PrDetail, ReviewRecord } from '@devdigest/shared';

/**
 * The PR reads the service needs. Satisfied by `container.pullStore`
 * (`PullsRepository`); wired at the top of `routes.ts`.
 */
export interface SmartDiffPullSource {
  /** The PR inside the workspace, or `undefined` when unknown / outside it. */
  getById(workspaceId: string, id: string): Promise<{ id: string } | undefined>;
  /** The PR's stored files (no defined order). */
  filesAndCommits(pullId: string): Promise<Pick<PrDetail, 'files'>>;
}

/**
 * The review read the service needs. Satisfied by `container.reviewRepo`
 * (`ReviewRepository`).
 */
export interface SmartDiffReviewSource {
  /** Every review of the PR, newest first, with findings. */
  reviewsForPull(prId: string): Promise<ReviewRecord[]>;
}
