import { describe, it, expect } from "vitest";
import { makeSkillItem } from "@/test/skill-fixtures";
import { filterSkills } from "./helpers";

const SKILLS = [
  makeSkillItem({ id: "a", name: "api-rubric", description: "REST rules" }),
  makeSkillItem({ id: "b", name: "tests", description: "Flag missing Coverage" }),
];
const ids = (search: string) => filterSkills(SKILLS, search).map((s) => s.id);

describe("filterSkills", () => {
  it("returns everything for an empty or blank search", () => {
    expect(ids("")).toEqual(["a", "b"]);
    expect(ids("   ")).toEqual(["a", "b"]);
  });

  it("matches the name or the description, ignoring case and outer spaces", () => {
    expect(ids(" API ")).toEqual(["a"]);
    expect(ids("coverage")).toEqual(["b"]);
    expect(ids("nothing")).toEqual([]);
  });
});
