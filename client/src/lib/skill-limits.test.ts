import { describe, it, expect } from "vitest";
import { isValidDescription, isValidName, isValidSkill, SKILL_LIMITS } from "./skill-limits";

const VALID = { name: "rule", description: "", body: "x" };
const of = (n: number) => "a".repeat(n);

describe("isValidName", () => {
  it("needs 1..max characters after trimming", () => {
    expect(isValidName("   ")).toBe(false);
    expect(isValidName(` ${of(SKILL_LIMITS.name)} `)).toBe(true);
    expect(isValidName(of(SKILL_LIMITS.name + 1))).toBe(false);
  });
});

describe("isValidDescription", () => {
  it("allows empty and up to the maximum", () => {
    expect(isValidDescription("")).toBe(true);
    expect(isValidDescription(of(SKILL_LIMITS.description))).toBe(true);
    expect(isValidDescription(of(SKILL_LIMITS.description + 1))).toBe(false);
  });
});

describe("isValidSkill", () => {
  it("checks the name, the description and the body bounds", () => {
    expect(isValidSkill(VALID)).toBe(true);
    expect(isValidSkill({ ...VALID, name: "" })).toBe(false);
    expect(isValidSkill({ ...VALID, description: of(SKILL_LIMITS.description + 1) })).toBe(false);
    expect(isValidSkill({ ...VALID, body: "" })).toBe(false);
    expect(isValidSkill({ ...VALID, body: of(SKILL_LIMITS.body) })).toBe(true);
    expect(isValidSkill({ ...VALID, body: of(SKILL_LIMITS.body + 1) })).toBe(false);
  });
});
