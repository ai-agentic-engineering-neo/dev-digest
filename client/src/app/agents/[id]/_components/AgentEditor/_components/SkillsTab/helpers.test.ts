import { describe, it, expect } from "vitest";
import type { AgentSkillLink, Skill } from "@devdigest/shared";
import {
  countEnabledLinks,
  filterLinks,
  isReorderable,
  moveDelta,
  newLink,
  removeLink,
  setLinkEnabled,
  toLinkPayload,
  unlinkedSkills,
} from "./helpers";

const link = (id: string, enabled = true, skill_enabled = true): AgentSkillLink => ({
  agent_id: "ag1",
  skill_id: id,
  order: 0,
  enabled,
  name: `skill-${id}`,
  type: "custom",
  skill_enabled,
});

describe("toLinkPayload", () => {
  it("keeps the order and each link's enabled flag", () => {
    expect(toLinkPayload([link("b"), link("a", false)])).toEqual([
      { skill_id: "b", enabled: true },
      { skill_id: "a", enabled: false },
    ]);
  });
});

describe("countEnabledLinks", () => {
  it("counts checked links whose skill is enabled globally", () => {
    expect(countEnabledLinks([link("a"), link("b", false), link("c", true, false)])).toBe(1);
  });
});

describe("filterLinks / unlinkedSkills / newLink", () => {
  it("filters by name", () => {
    expect(filterLinks([link("a"), link("b")], "SKILL-B").map((l) => l.skill_id)).toEqual(["b"]);
  });

  it("lists only skills not linked yet, and appends a new one enabled", () => {
    const sk = { id: "c", name: "c", type: "security", enabled: false } as Skill;
    expect(unlinkedSkills([{ ...sk, id: "a" }, sk], [link("a")]).map((s) => s.id)).toEqual(["c"]);
    expect(newLink("ag1", sk, 2)).toMatchObject({ skill_id: "c", order: 2, enabled: true, skill_enabled: false });
  });
});

describe("moveDelta", () => {
  it("moves only with Alt+arrow", () => {
    expect(moveDelta("ArrowUp", true)).toBe(-1);
    expect(moveDelta("ArrowDown", true)).toBe(1);
    expect(moveDelta("ArrowDown", false)).toBe(0);
    expect(moveDelta("Enter", true)).toBe(0);
  });
});

describe("isReorderable", () => {
  it("allows reordering only with a blank filter", () => {
    expect(isReorderable("  ")).toBe(true);
    expect(isReorderable("rubric")).toBe(false);
  });
});

describe("setLinkEnabled / removeLink", () => {
  it("changes only the named link's flag", () => {
    expect(setLinkEnabled([link("a"), link("b")], "b", false).map((l) => l.enabled)).toEqual([true, false]);
  });

  it("drops only the named link", () => {
    expect(removeLink([link("a"), link("b")], "a").map((l) => l.skill_id)).toEqual(["b"]);
  });
});
