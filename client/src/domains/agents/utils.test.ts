import { describe, it, expect } from "vitest";
import type { AgentSkill, Skill } from "@devdigest/shared";
import {
  appendAgentSkill,
  countActiveAgentSkills,
  getUnassignedSkills,
  hasAgentSkillsChanged,
  moveAgentSkill,
  removeAgentSkill,
  toSetAgentSkillsInput,
  toggleAgentSkill,
} from "./utils";

function buildSkill(id: string, enabled = true): Skill {
  return { id, name: id, description: "", type: "custom", source: "manual", body: "", enabled, version: 1 };
}

const LIST: AgentSkill[] = [
  { order: 0, enabled: true, skill: buildSkill("first") },
  { order: 1, enabled: false, skill: buildSkill("second") },
  { order: 2, enabled: true, skill: buildSkill("third", false) },
];

function getIds(agentSkills: AgentSkill[]): string[] {
  return agentSkills.map((agentSkill) => {
    return agentSkill.skill.id;
  });
}

describe("agent skill draft utils", () => {
  it("counts only skills on for the agent and on globally", () => {
    expect(countActiveAgentSkills(LIST)).toBe(1);
  });

  it("moves an item and renumbers the order", () => {
    const moved = moveAgentSkill(LIST, 2, -1);

    expect(getIds(moved)).toEqual(["first", "third", "second"]);
    expect(moved.map((agentSkill) => agentSkill.order)).toEqual([0, 1, 2]);
    expect(moveAgentSkill(LIST, 0, -1)).toBe(LIST);
    expect(moveAgentSkill(LIST, 2, 1)).toBe(LIST);
  });

  it("toggles, removes and appends", () => {
    expect(toggleAgentSkill(LIST, "second", true)[1]?.enabled).toBe(true);
    expect(getIds(removeAgentSkill(LIST, "first"))).toEqual(["second", "third"]);

    const appended = appendAgentSkill(LIST, buildSkill("fourth"));

    expect(appended[3]).toMatchObject({ order: 3, enabled: true });
  });

  it("lists unassigned skills", () => {
    const skills = [buildSkill("first"), buildSkill("other")];

    const unassignedIds = getUnassignedSkills(skills, LIST).map((skill) => {
      return skill.id;
    });

    expect(unassignedIds).toEqual(["other"]);
  });

  it("detects changes in order and switches", () => {
    expect(hasAgentSkillsChanged(LIST, LIST)).toBe(false);
    expect(hasAgentSkillsChanged(moveAgentSkill(LIST, 0, 1), LIST)).toBe(true);
    expect(hasAgentSkillsChanged(toggleAgentSkill(LIST, "first", false), LIST)).toBe(true);
    expect(hasAgentSkillsChanged(LIST.slice(1), LIST)).toBe(true);
  });

  it("builds the PUT body in list order", () => {
    expect(toSetAgentSkillsInput(LIST)).toEqual({
      skills: [
        { skill_id: "first", enabled: true },
        { skill_id: "second", enabled: false },
        { skill_id: "third", enabled: true },
      ],
    });
  });
});
