/**
 * Ports the (not yet migrated) reviews module needs from other modules.
 * `src/composition.ts` passes the agents and repo-intel facades in; both
 * satisfy these shapes structurally, so this file imports nothing.
 */

/**
 * Agent lookup. Generic over the agent shape until migration step 4 gives
 * reviews its own agent type (legacy code uses `ReviewAgents<AgentRow>`).
 */
export interface ReviewAgents<A> {
  listEnabled(workspaceId: string): Promise<A[]>;
  getById(workspaceId: string, id: string): Promise<A | undefined>;
}

/** Repo-intel reads used for prompt enrichment (only the fields reviews reads). */
export interface ReviewRepoIntel {
  getCallerSignatures(
    repoId: string,
    changedFiles: string[],
    limit?: number,
  ): Promise<{ file: string; symbol: string; signature: string }[]>;
  getRepoMap(repoId: string): Promise<{ text: string; tokens: number; cached: boolean; degraded?: boolean }>;
  getFileRank(repoId: string, paths: string[]): Promise<{ path: string; percentile: number }[]>;
}
