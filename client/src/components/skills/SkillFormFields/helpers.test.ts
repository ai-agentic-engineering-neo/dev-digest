import { describe, it, expect } from "vitest";
import { SKILL_NAME_MAX } from "./constants";
import { cleanDraft, draftErrors, isDraftValid, type SkillDraft } from "./helpers";

const DRAFT: SkillDraft = { name: "rule", description: "When X, check Y.", type: "rubric", body: "# Rule" };

describe("draftErrors", () => {
  it("is empty for a complete draft", () => {
    expect(draftErrors(DRAFT)).toEqual({});
    expect(isDraftValid(DRAFT)).toBe(true);
  });

  it("flags blank (after trim) and over-limit fields", () => {
    const errors = draftErrors({ ...DRAFT, description: "   ", name: "x".repeat(SKILL_NAME_MAX + 1) });
    expect(errors.description).toEqual({ kind: "required" });
    expect(errors.name).toEqual({ kind: "tooLong", count: SKILL_NAME_MAX + 1, max: SKILL_NAME_MAX });
    expect(isDraftValid({ ...DRAFT, body: "" })).toBe(false);
  });

  it("trims before sending", () => {
    expect(cleanDraft({ ...DRAFT, name: "  rule  ", body: "\n# Rule\n" })).toEqual(DRAFT);
  });
});
