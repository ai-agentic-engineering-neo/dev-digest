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
  /** Linked AND enabled skills of the agent, in prompt order. */
  promptSkillsFor(workspaceId: string, agentId: string): Promise<ReviewSkill[]>;
}

export type ReviewPromptSkills = Pick<ReviewAgents<unknown>, 'promptSkillsFor'>;

/** The fields reviews reads from a skill that goes into the prompt. */
export interface ReviewSkill {
  id: string;
  version: number;
  name: string;
  type: string;
  description: string;
  body: string;
}

/** One skill that was in a run's prompt. */
export interface UsedSkill {
  skillId: string;
  version: number;
  order: number;
}

export interface RunSkillsRepository {
  /** Snapshot the skills of a completed run; skills deleted meanwhile are skipped. */
  record(workspaceId: string, runId: string, used: UsedSkill[]): Promise<void>;
}

export interface TokenCounter {
  count(text: string): number;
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
