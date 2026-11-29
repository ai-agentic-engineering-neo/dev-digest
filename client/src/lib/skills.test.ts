import { describe, it, expect } from "vitest";
import type { Skill } from "@devdigest/shared";
import { filterSkills, isImportedSkill, needsVetting } from "./skills";

const mk = (name: string, description = "", type: Skill["type"] = "custom"): Skill => ({
  id: name,
  name,
  description,
  type,
  source: "manual",
  body: "b",
  enabled: true,
  version: 1,
});

describe("filterSkills", () => {
  const list = [mk("test-edge-cases", "Boundaries", "rubric"), mk("no-then", "Use async/await", "convention")];

  it("returns everything for a blank query", () => {
    expect(filterSkills(list, "  ")).toBe(list);
  });

  it("matches name, description and type, case-insensitively", () => {
    expect(filterSkills(list, "EDGE").map((s) => s.name)).toEqual(["test-edge-cases"]);
    expect(filterSkills(list, "await").map((s) => s.name)).toEqual(["no-then"]);
    expect(filterSkills(list, "convention").map((s) => s.name)).toEqual(["no-then"]);
    expect(filterSkills(list, "zzz")).toEqual([]);
  });
});

describe("needsVetting", () => {
  it("flags imported skills only while disabled", () => {
    expect(needsVetting({ source: "imported_file", enabled: false })).toBe(true);
    expect(needsVetting({ source: "imported_file", enabled: true })).toBe(false);
    expect(needsVetting({ source: "manual", enabled: false })).toBe(false);
    expect(isImportedSkill({ source: "community" })).toBe(true);
  });
});
