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

/** Adds `skill_count` to agent DTOs with one query for the whole list. */
export class AttachSkillCounts {
  constructor(private readonly deps: { skills: AgentSkillsReader }) {}

  async execute<A extends { id: string }>(
    workspaceId: string,
    agents: A[],
  ): Promise<(A & { skill_count: number })[]> {
    const counts = await this.deps.skills.countByAgent(
      workspaceId,
      agents.map((a) => a.id),
    );
    return agents.map((a) => ({ ...a, skill_count: counts.get(a.id) ?? 0 }));
  }
}

/** A skill reaches a prompt only when it is linked to the agent AND enabled. */
export class PromptSkillsFor {
  constructor(private readonly deps: { skills: AgentSkillsReader }) {}

  async execute(agentId: string): Promise<PromptSkill[]> {
    const linked = await this.deps.skills.linkedSkills(agentId);
    return linked.filter((s) => s.enabled).map(({ enabled: _enabled, ...skill }) => skill);
  }
}
