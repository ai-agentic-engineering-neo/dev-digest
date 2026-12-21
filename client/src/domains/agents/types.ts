import type { SetAgentSkillsInput } from "@devdigest/shared";

/** What the save mutation takes: the agent id and its whole skill list. */
export interface ISetAgentSkillsVariables {
  agentId: string;
  input: SetAgentSkillsInput;
}
