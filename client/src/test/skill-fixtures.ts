import type { Skill, SkillListItem } from "@devdigest/shared";

export function makeSkill(over: Partial<Skill> = {}): Skill {
  return {
    id: "sk1",
    name: "uncovered-branch-gate",
    description: "Flag a new branch without a test",
    type: "rubric",
    source: "manual",
    body: "# Rule\n- check **branches**",
    enabled: true,
    version: 2,
    ...over,
  };
}

export function makeSkillItem(over: Partial<SkillListItem> = {}): SkillListItem {
  return { ...makeSkill(), used_by_count: 2, pull_rate: 0.5, accept_rate: null, ...over };
}
