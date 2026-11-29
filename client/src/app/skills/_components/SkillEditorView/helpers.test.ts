import { describe, it, expect } from "vitest";
import type { Skill } from "@devdigest/shared";
import { SKILL_NAME_MAX } from "@/lib/skill-limits";
import { EMPTY_SKILL_FORM, bumpsVersion, formFromSkill, skillPatch, validateSkillForm, lineDiff, resolveSkillTab } from "./helpers";

const SKILL: Skill = {
  id: "s1",
  name: "edge-cases",
  description: "Use when…",
  type: "rubric",
  source: "manual",
  body: "# Body",
  enabled: true,
  version: 3,
};

describe("validateSkillForm", () => {
  it("requires name, description and body", () => {
    expect(validateSkillForm(EMPTY_SKILL_FORM)).toBe("editor.required");
    expect(validateSkillForm({ ...formFromSkill(SKILL), description: "   " })).toBe("editor.required");
  });
  it("enforces the shared max lengths", () => {
    expect(validateSkillForm({ ...formFromSkill(SKILL), name: "x".repeat(SKILL_NAME_MAX + 1) })).toBe("editor.tooLong");
  });
  it("accepts a complete draft", () => {
    expect(validateSkillForm(formFromSkill(SKILL))).toBeNull();
  });
});

describe("skillPatch / bumpsVersion", () => {
  it("is empty when nothing changed", () => {
    expect(skillPatch(SKILL, formFromSkill(SKILL))).toEqual({});
  });
  it("sends only changed, trimmed fields", () => {
    const patch = skillPatch(SKILL, { ...formFromSkill(SKILL), name: " edge-cases-2 ", body: "# New" });
    expect(patch).toEqual({ name: "edge-cases-2", body: "# New" });
    expect(bumpsVersion(patch)).toBe(true);
  });
  it("a toggle alone does not bump the version", () => {
    const patch = skillPatch(SKILL, { ...formFromSkill(SKILL), enabled: false });
    expect(patch).toEqual({ enabled: false });
    expect(bumpsVersion(patch)).toBe(false);
  });
});

describe("resolveSkillTab", () => {
  it("accepts known tabs and falls back to config", () => {
    expect(resolveSkillTab("versions")).toBe("versions");
    expect(resolveSkillTab("nope")).toBe("config");
    expect(resolveSkillTab(null)).toBe("config");
  });
});

describe("lineDiff", () => {
  it("marks added, removed and unchanged lines in order", () => {
    expect(lineDiff("a\nb\nc", "a\nB\nc\nd")).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "add", text: "B" },
      { kind: "same", text: "c" },
      { kind: "add", text: "d" },
    ]);
  });

  it("reports no change for identical bodies", () => {
    expect(lineDiff("x\ny", "x\ny").every((l) => l.kind === "same")).toBe(true);
  });
});
