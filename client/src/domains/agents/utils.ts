import type { AgentSkill, SetAgentSkillsInput, Skill } from "@devdigest/shared";

/** True when the skill reaches the agent's prompt: on for this agent and on globally. */
export function isAgentSkillActive(agentSkill: AgentSkill): boolean {
  return agentSkill.enabled && agentSkill.skill.enabled;
}

export function countActiveAgentSkills(agentSkills: AgentSkill[]): number {
  return agentSkills.filter(isAgentSkillActive).length;
}

/** A copy of the list with the item at `index` moved one place up (-1) or down (+1). */
export function moveAgentSkill(agentSkills: AgentSkill[], index: number, direction: -1 | 1): AgentSkill[] {
  const targetIndex = index + direction;

  if (targetIndex < 0 || targetIndex >= agentSkills.length) {
    return agentSkills;
  }

  const reordered = [...agentSkills];
  const [moved] = reordered.splice(index, 1);

  if (!moved) {
    return agentSkills;
  }

  reordered.splice(targetIndex, 0, moved);

  return renumberAgentSkills(reordered);
}

export function toggleAgentSkill(agentSkills: AgentSkill[], skillId: string, enabled: boolean): AgentSkill[] {
  return agentSkills.map((agentSkill) => {
    return agentSkill.skill.id === skillId ? { ...agentSkill, enabled } : agentSkill;
  });
}

export function removeAgentSkill(agentSkills: AgentSkill[], skillId: string): AgentSkill[] {
  const remaining = agentSkills.filter((agentSkill) => {
    return agentSkill.skill.id !== skillId;
  });

  return renumberAgentSkills(remaining);
}

/** Appends the skill, enabled for this agent. */
export function appendAgentSkill(agentSkills: AgentSkill[], skill: Skill): AgentSkill[] {
  return [...agentSkills, { order: agentSkills.length, enabled: true, skill }];
}

/** Skills not yet assigned to the agent, in their original order. */
export function getUnassignedSkills<TSkill extends Skill>(skills: TSkill[], agentSkills: AgentSkill[]): TSkill[] {
  const assignedIds = new Set(
    agentSkills.map((agentSkill) => {
      return agentSkill.skill.id;
    }),
  );

  return skills.filter((skill) => {
    return !assignedIds.has(skill.id);
  });
}

/** True when the two lists differ in skills, order or per-agent switches. */
export function hasAgentSkillsChanged(draft: AgentSkill[], saved: AgentSkill[]): boolean {
  if (draft.length !== saved.length) {
    return true;
  }

  return draft.some((agentSkill, index) => {
    const savedSkill = saved[index];

    return !savedSkill || savedSkill.skill.id !== agentSkill.skill.id || savedSkill.enabled !== agentSkill.enabled;
  });
}

/** The PUT body: the full list, array index = prompt order. */
export function toSetAgentSkillsInput(agentSkills: AgentSkill[]): SetAgentSkillsInput {
  return {
    skills: agentSkills.map((agentSkill) => {
      return { skill_id: agentSkill.skill.id, enabled: agentSkill.enabled };
    }),
  };
}

function renumberAgentSkills(agentSkills: AgentSkill[]): AgentSkill[] {
  return agentSkills.map((agentSkill, index) => {
    return { ...agentSkill, order: index };
  });
}
