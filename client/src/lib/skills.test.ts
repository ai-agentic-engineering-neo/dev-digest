import { describe, it, expect } from "vitest";
import { approxTokens, needsVetting, renderSkillBlock, skillOrigin, toSkillName } from "./skills";

describe("skills helpers", () => {
  it("renders the exact block the model receives (mirrors reviewer-core)", () => {
    expect(renderSkillBlock({ name: "edge-cases", description: "Flag missing nulls.", body: "## Check\n- x\n" })).toBe(
      "### Skill: edge-cases\n> Flag missing nulls.\n\n## Check\n- x",
    );
    expect(renderSkillBlock({ name: "a-b", description: "  ", body: "body" })).toBe("### Skill: a-b\n\nbody");
  });

  it("estimates ~4 chars per token", () => {
    expect(approxTokens("")).toBe(0);
    expect(approxTokens("abcd")).toBe(1);
    expect(approxTokens("abcde")).toBe(2);
  });

  it("collapses sources into four origins and flags unvetted imports", () => {
    expect(skillOrigin("imported_file")).toBe("imported");
    expect(skillOrigin("imported_url")).toBe("imported");
    expect(skillOrigin("community")).toBe("community");
    expect(needsVetting({ source: "imported_file", enabled: false })).toBe(true);
    expect(needsVetting({ source: "imported_file", enabled: true })).toBe(false);
    expect(needsVetting({ source: "manual", enabled: false })).toBe(false);
  });

  it("turns a filename into a kebab-case skill name", () => {
    expect(toSkillName("Flaky Tests.md")).toBe("flaky-tests");
    expect(toSkillName("__PR_quality__.zip")).toBe("pr-quality");
  });
});
