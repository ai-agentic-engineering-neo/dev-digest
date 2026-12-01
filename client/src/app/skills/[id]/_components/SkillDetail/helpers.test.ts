import { describe, it, expect } from "vitest";
import { toSkillTab } from "./helpers";

describe("toSkillTab", () => {
  it("keeps a known tab and falls back to Config otherwise", () => {
    expect(toSkillTab("versions")).toBe("versions");
    expect(toSkillTab(null)).toBe("config");
    expect(toSkillTab("nope")).toBe("config");
  });
});
