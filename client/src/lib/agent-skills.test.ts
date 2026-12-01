import { describe, it, expect } from "vitest";
import { linkedSkillIds } from "./agent-skills";

describe("linkedSkillIds", () => {
  it("returns the ids by prompt order without reordering the input", () => {
    const links = [
      { agent_id: "a", skill_id: "second", order: 1 },
      { agent_id: "a", skill_id: "first", order: 0 },
    ];
    expect(linkedSkillIds(links)).toEqual(["first", "second"]);
    expect(links[0]!.skill_id).toBe("second");
    expect(linkedSkillIds([])).toEqual([]);
  });
});
