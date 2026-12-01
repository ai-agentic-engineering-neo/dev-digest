import type { PrDetail } from '@devdigest/shared';

/** What a GitHub detail fetch replaces in the stored pull request. */
export type PullDetailSnapshot = Pick<
  PrDetail,
  | 'title'
  | 'branch'
  | 'head_sha'
  | 'body'
  | 'additions'
  | 'deletions'
  | 'files_count'
  | 'files'
  | 'commits'
>;

export interface PullDetailRepository {
  /**
   * Replaces the PR's files and commits and updates its fields, all or nothing.
   * A PR outside the workspace is left untouched.
   */
  replaceDetail(workspaceId: string, prId: string, detail: PullDetailSnapshot): Promise<void>;
}
