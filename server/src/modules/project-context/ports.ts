/**
 * What the project-context service needs from outside.
 */
import type { Repo } from '@devdigest/shared';

export interface ContextRepoLookup {
  getById(workspaceId: string, id: string): Promise<Pick<Repo, 'owner' | 'name' | 'clone_path'> | undefined>;
}

/** Read-only view of a clone's working tree. Every failure answers null, `[]` or `false`. */
export interface DocFileSystem {
  exists(root: string): Promise<boolean>;
  /** Regular files only (no symlinks), POSIX relative paths. */
  walk(
    root: string,
    opts: { excludeDirs: readonly string[]; maxBytes: number },
  ): Promise<{ path: string; size: number }[]>;
  readHead(root: string, rel: string, bytes: number): Promise<string | null>;
  read(root: string, rel: string): Promise<string | null>;
}

/** HEAD commit of a repository's clone, or null when it cannot be resolved. */
export type CloneHead = (repo: { owner: string; name: string }) => Promise<string | null>;
