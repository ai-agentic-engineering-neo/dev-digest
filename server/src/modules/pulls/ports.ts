import type { PrMeta } from '@devdigest/shared';

/**
 * Ports the pulls use cases need. Implemented by `PullRepository` (Drizzle) in
 * the outer ring; the service only ever sees these interfaces.
 */

/** The repo fields a PR sync needs (workspace-scoped lookup result). */
export interface PullRepoRef {
  id: string;
  owner: string;
  name: string;
}

/** A persisted PR whose diff stats are still zero (not on GitHub's list payload). */
export interface PullMissingStats {
  id: string;
  number: number;
}

export interface PullDiffStats {
  additions: number;
  deletions: number;
  filesCount: number;
}

export interface PullStore {
  findRepo(workspaceId: string, repoId: string): Promise<PullRepoRef | undefined>;
  /** Idempotent import: insert new PRs, refresh title/head/status/updated_at of known ones. */
  upsertFromGitHub(workspaceId: string, repoId: string, pulls: PrMeta[]): Promise<void>;
  listMissingDiffStats(repoId: string, limit: number): Promise<PullMissingStats[]>;
  updateDiffStats(pullId: string, stats: PullDiffStats): Promise<void>;
  markPolled(repoId: string, at: Date): Promise<void>;
}

/** Minimal structured logger (pino-compatible), so the service stays framework-free. */
export interface SyncLogger {
  warn(obj: object, msg: string): void;
}
