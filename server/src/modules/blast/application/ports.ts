import type { FlatBlast } from '../domain/blast-map.js';

export type { Logger } from '../../../kernel/ports.js';

/** The PR's repo and the paths of its changed files, or null when the PR is not in the workspace. */
export interface PullChangedFilesReader {
  load(workspaceId: string, prId: string): Promise<{ repoId: string; files: string[] } | null>;
}

/** The prebuilt code index (structurally the repo-intel facade; repo-intel is not imported here). */
export interface BlastIndex {
  getBlastRadius(repoId: string, files: string[]): Promise<FlatBlast>;
}
