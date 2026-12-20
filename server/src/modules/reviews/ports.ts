import type { ActiveSkill } from './types.js';

/** Reads the skills a review run puts into an agent's prompt. */
export interface ActiveSkillReader {
  /** Skills enabled on the link AND on the skill, in the agent's link order. */
  listActiveSkills(workspaceId: string, agentId: string): Promise<ActiveSkill[]>;
}
