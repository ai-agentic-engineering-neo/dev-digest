import type { AgentSkill } from '@devdigest/shared';
import type { AgentSkillSelection } from './types.js';

/** The agent side of the `agent_skills` links. */
export interface AgentSkillStore {
  hasAgent(workspaceId: string, agentId: string): Promise<boolean>;

  /** The agent's skills in prompt order. */
  listAgentSkills(agentId: string): Promise<AgentSkill[]>;

  /** The subset of `skillIds` that belong to the workspace. */
  findWorkspaceSkillIds(workspaceId: string, skillIds: string[]): Promise<string[]>;

  /** Replace the agent's whole list in one transaction; order = array index. */
  replaceAgentSkills(agentId: string, selections: AgentSkillSelection[]): Promise<void>;

  /** Link one skill at an order, keeping its enabled flag if already linked. */
  linkSkill(agentId: string, skillId: string, order: number): Promise<void>;
}
