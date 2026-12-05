import type { PullRef } from '@devdigest/shared';

/** Application ring: what the pulls use cases need from storage, in contract types. */
export interface PullsRepository {
  /** True when the repo exists in the workspace. */
  repoExists(workspaceId: string, repoId: string): Promise<boolean>;
  /** The imported PR `number` of the repo, scoped to the workspace; null when not imported. */
  findByNumber(workspaceId: string, repoId: string, number: number): Promise<PullRef | null>;
}
