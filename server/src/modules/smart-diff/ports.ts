import type { FindingLocationRow, SmartDiffInputFile } from './domain.js';

/** Application ring: what the Smart Diff use case needs from storage. All queries are workspace-scoped. */
export interface SmartDiffRepository {
  findPull(workspaceId: string, prId: string): Promise<{ id: string } | null>;
  /** The PR's changed files (`pr_files`), in stored order. */
  listFiles(workspaceId: string, prId: string): Promise<SmartDiffInputFile[]>;
  /** Every `kind = 'review'` review of the PR with its findings (one row per finding, one row for a review without findings). */
  listFindingRows(workspaceId: string, prId: string): Promise<FindingLocationRow[]>;
}
