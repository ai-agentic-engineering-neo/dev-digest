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
