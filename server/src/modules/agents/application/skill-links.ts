import type { AgentSkillsReader, PromptSkill, SkillOwnership } from './ports.js';

/** Dedupes the requested ids (first occurrence wins) and rejects foreign skills. */
export class PrepareSkillLinks {
  constructor(private readonly deps: { ownership: SkillOwnership }) {}

  async execute(workspaceId: string, skillIds: string[]): Promise<string[]> {
    const unique = [...new Set(skillIds.map((id) => id.toLowerCase()))];
    await this.deps.ownership.assertOwned(workspaceId, unique);
    return unique;
  }
}

/** Linked skills per agent, one query for the whole list; agents without links are absent. */
export class CountAgentSkills {
  constructor(private readonly deps: { skills: AgentSkillsReader }) {}

  execute(workspaceId: string, agentIds: string[]): Promise<Map<string, number>> {
    return this.deps.skills.countByAgent(workspaceId, agentIds);
  }
}

/** A skill reaches a prompt only when it is linked to the agent AND enabled. */
export class PromptSkillsFor {
  constructor(private readonly deps: { skills: AgentSkillsReader }) {}

  async execute(workspaceId: string, agentId: string): Promise<PromptSkill[]> {
    const linked = await this.deps.skills.linkedSkills(workspaceId, agentId);
    return linked.filter((s) => s.enabled).map(({ enabled: _enabled, ...skill }) => skill);
  }
}
