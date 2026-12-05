import type { PriorEntry } from '@devdigest/shared';
import type { BlastResultLike } from './domain.js';

/** PR reads the blast use case needs (satisfied by `container.pullStore`). */
export interface BlastPulls {
  getById(workspaceId: string, id: string): Promise<{ id: string; repoId: string; number: number } | undefined>;
  filesAndCommits(pullId: string): Promise<{ files: { path: string }[] }>;
}

/** The repo-intel facade's blast read (satisfied by `container.repoIntel`). */
export interface BlastIntel {
  getBlastRadius(repoId: string, changedFiles: string[]): Promise<BlastResultLike>;
}

/** The repo's `owner/name` (satisfied by `container.repoStore`). */
export interface BlastRepos {
  getById(workspaceId: string, id: string): Promise<{ owner: string; name: string } | undefined>;
}

/** Earlier PRs touching given files (satisfied structurally by the GitHub client). */
export interface PriorPrSource {
  listPullsTouchingFiles(
    repo: { owner: string; name: string },
    files: string[],
    opts: { excludeNumber: number; limit: number },
  ): Promise<PriorEntry[]>;
}
