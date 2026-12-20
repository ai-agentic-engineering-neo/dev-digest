import { describe, it, expect } from "vitest";
import type { Skill } from "@devdigest/shared";
import {
  encodeBase64,
  estimateTokens,
  filterSkills,
  getChangedSkillFields,
  getSkillFormErrorKeys,
  hasImportableExtension,
  isUntrustedSource,
} from "./utils";

const SKILL: Skill = {
  id: "sk1",
  name: "edge-cases",
  description: "Flag missing edge cases.",
  type: "rubric",
  source: "manual",
  body: "# Edge cases",
  enabled: true,
  version: 1,
};

describe("skills utils", () => {
  it("estimates tokens as characters / 4, rounded up like the server", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("a".repeat(400))).toBe(100);
    expect(estimateTokens("a".repeat(1017))).toBe(255);
    expect(estimateTokens("a".repeat(1))).toBe(1);
  });

  it("filters by name, description and type", () => {
    const skills = [SKILL, { ...SKILL, id: "sk2", name: "flaky-tests", description: "Flag flaky tests.", type: "custom" as const }];

    expect(filterSkills(skills, "")).toHaveLength(2);
    expect(filterSkills(skills, "FLAKY").map((skill) => skill.id)).toEqual(["sk2"]);
    expect(filterSkills(skills, "rubric").map((skill) => skill.id)).toEqual(["sk1"]);
  });

  it("treats imported and community skills as untrusted", () => {
    expect(isUntrustedSource("imported_file")).toBe(true);
    expect(isUntrustedSource("community")).toBe(true);
    expect(isUntrustedSource("manual")).toBe(false);
  });

  it("accepts only .md, .markdown and .zip files", () => {
    expect(hasImportableExtension("SKILL.MD")).toBe(true);
    expect(hasImportableExtension("skill.markdown")).toBe(true);
    expect(hasImportableExtension("bundle.zip")).toBe(true);
    expect(hasImportableExtension("run.sh")).toBe(false);
  });

  it("encodes bytes as base64", () => {
    const bytes = new TextEncoder().encode("# Hi").buffer;

    expect(encodeBase64(bytes as ArrayBuffer)).toBe(btoa("# Hi"));
  });

  it("reports the first error key per invalid field", () => {
    const errors = getSkillFormErrorKeys({ name: " ", description: "", type: "custom", body: "  " });

    expect(errors).toEqual({
      name: "form.errors.nameRequired",
      description: "form.errors.descriptionRequired",
      body: "form.errors.bodyRequired",
    });
    expect(getSkillFormErrorKeys({ name: "a", description: "b", type: "custom", body: "c" })).toEqual({});
  });

  it("returns only the changed fields", () => {
    const values = { name: SKILL.name, description: SKILL.description, type: SKILL.type, body: "# New" };

    expect(getChangedSkillFields(SKILL, values)).toEqual({ body: "# New" });
  });
});
