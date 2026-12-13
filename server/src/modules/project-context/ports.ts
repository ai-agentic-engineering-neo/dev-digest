/**
 * What the project-context service needs from outside.
 */
import type { Repo } from '@devdigest/shared';
import type { UsageDirect, UsageLink } from './domain.js';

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

/** Which agents read which documents: the workspace's agents, for one repository. */
export interface AgentContextUsage {
  /** Direct attachments for the repo, and enabled skill links, of the workspace's agents. */
  contextUsage(workspaceId: string, repoId: string): Promise<{ direct: UsageDirect[]; links: UsageLink[] }>;
}

export interface SkillContextUsage {
  /** The subset of `skillIds` whose skill is enabled. */
  enabledIds(skillIds: readonly string[]): Promise<string[]>;
  contextPathsForSkills(skillIds: readonly string[], repoId: string): Promise<Map<string, string[]>>;
}
