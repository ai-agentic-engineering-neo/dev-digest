import { describe, it, expect } from "vitest";
import * as contract from "@devdigest/shared";
import { SKILL_BODY_MAX, SKILL_DESCRIPTION_MAX, SKILL_NAME_MAX, SKILL_TYPES } from "./constants";

describe("skills constants", () => {
  it("match the contract limits", () => {
    expect(SKILL_NAME_MAX).toBe(contract.SKILL_NAME_MAX);
    expect(SKILL_DESCRIPTION_MAX).toBe(contract.SKILL_DESCRIPTION_MAX);
    expect(SKILL_BODY_MAX).toBe(contract.SKILL_BODY_MAX);
  });

  it("list every contract skill type", () => {
    expect([...SKILL_TYPES].sort()).toEqual([...contract.SkillType.options].sort());
  });
});
