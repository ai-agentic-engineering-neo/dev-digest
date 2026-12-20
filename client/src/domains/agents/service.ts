import type { AgentSkill } from "@devdigest/shared";
import { api } from "@/lib/api";
import type { ISetAgentSkillsVariables } from "./types";

/** The skills assigned to an agent, in prompt order. */
export function fetchAgentSkills(agentId: string): Promise<AgentSkill[]> {
  return api.get<AgentSkill[]>(`/agents/${agentId}/skills`);
}

/** Replaces an agent's whole skill list (order, per-agent switches). */
export function setAgentSkills({ agentId, input }: ISetAgentSkillsVariables): Promise<AgentSkill[]> {
  return api.put<AgentSkill[]>(`/agents/${agentId}/skills`, input);
}
