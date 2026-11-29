import type { PrCommit, PrDetail, PrFile, PrMeta } from '@devdigest/shared';
import type { TxHandle } from '../../platform/unit-of-work.js';
import type { DiffStats, PullRecord, RepoCoords } from './types.js';

/**
 * Persistence port for the pulls use cases. `PullsRepository` (Drizzle)
 * implements it; hermetic service tests pass an in-memory fake.
 */
export interface PullsStore {
  findRepo(workspaceId: string, repoId: string): Promise<RepoCoords | undefined>;
  findRepoById(repoId: string): Promise<RepoCoords | undefined>;
  findPull(workspaceId: string, prId: string): Promise<PullRecord | undefined>;
  listByRepo(repoId: string): Promise<PullRecord[]>;
  upsertFromGitHub(workspaceId: string, repoId: string, pulls: PrMeta[], tx?: TxHandle): Promise<number>;
  updateDiffStats(prId: string, stats: DiffStats): Promise<void>;
  touchRepoPolled(repoId: string, at: Date, tx?: TxHandle): Promise<void>;
  latestReviewScores(prIds: string[]): Promise<Map<string, number | null>>;
  runCosts(prIds: string[]): Promise<{ prId: string | null; costUsd: number | null }[]>;
  replaceDetail(prId: string, detail: PrDetail, tx?: TxHandle): Promise<void>;
  listFiles(prId: string): Promise<PrFile[]>;
  listCommits(prId: string): Promise<PrCommit[]>;
}
