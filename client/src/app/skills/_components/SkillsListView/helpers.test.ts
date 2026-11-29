import { describe, it, expect } from "vitest";
import { skillsHref } from "./helpers";

describe("skillsHref", () => {
  it("sets, replaces and removes the param, keeping others", () => {
    expect(skillsHref("", "skill", "s1")).toBe("/skills?skill=s1");
    expect(skillsHref("skill=s1&x=1", "skill", "s2")).toBe("/skills?skill=s2&x=1");
    expect(skillsHref("skill=s1", "skill", null)).toBe("/skills");
  });
});
