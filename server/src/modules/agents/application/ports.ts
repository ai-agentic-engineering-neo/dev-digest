/** Ports of the new ring code in the (not yet migrated) agents module. */

/** A skill as it goes into an agent's review prompt. */
export interface PromptSkill {
  id: string;
  version: number;
  name: string;
  type: string;
  description: string;
  body: string;
}

/** Skills facade, passed in by `src/composition.ts`. */
export interface SkillOwnership {
  assertOwned(workspaceId: string, skillIds: string[]): Promise<void>;
}

/** Read side of `agent_skills` joined with `skills`. */
export interface AgentSkillsReader {
  /** Number of linked skills per agent; agents without links are absent. */
  countByAgent(workspaceId: string, agentIds: string[]): Promise<Map<string, number>>;
  /** Skills linked to the workspace's agent (same workspace only), in link order. */
  linkedSkills(workspaceId: string, agentId: string): Promise<(PromptSkill & { enabled: boolean })[]>;
}
