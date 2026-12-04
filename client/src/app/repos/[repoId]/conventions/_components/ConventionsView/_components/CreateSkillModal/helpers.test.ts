import { describe, it, expect } from "vitest";
import type { ConventionCandidate } from "@devdigest/shared";
import { buildSkillDraft, ruleSlug, type DraftText } from "./helpers";

const TEXT: DraftText = {
  description: (count, repo) => `${count} house conventions extracted from ${repo}`,
  intro: (repo) => `House conventions for \`${repo}\`.`,
  detectedIn: (path) => `Detected in \`${path}\`:`,
};

const C1: ConventionCandidate = {
  id: "c1",
  rule: "Always use async/await instead of .then() chains",
  evidence_path: "src/api/users.ts",
  evidence_snippet: "const user = await db.users.find(id);",
  confidence: 0.91,
  accepted: true,
};

describe("buildSkillDraft", () => {
  it("prefills a convention skill named after the repo", () => {
    const draft = buildSkillDraft("payments-api", [C1], TEXT);
    expect(draft).toMatchObject({
      name: "payments-api-conventions",
      description: "1 house conventions extracted from payments-api",
      type: "convention",
      enabled: true,
    });
  });

  it("writes one section per rule with its evidence", () => {
    const { body } = buildSkillDraft("payments-api", [C1], TEXT);
    expect(body).toContain("# payments-api-conventions\n\nHouse conventions for `payments-api`.");
    expect(body).toContain("## always-use-async-await-instead-of-then-chains\nAlways use async/await");
    expect(body).toContain("Detected in `src/api/users.ts`:\n```\nconst user = await db.users.find(id);\n```");
  });

  it("uses a longer fence when the snippet itself contains backticks", () => {
    const { body } = buildSkillDraft("api", [{ ...C1, evidence_snippet: "const s = ```x```;" }], TEXT);
    expect(body).toContain("````\nconst s = ```x```;\n````");
  });

  it("ruleSlug keeps headings short and never empty", () => {
    expect(ruleSlug("x".repeat(80))).toHaveLength(48);
    expect(ruleSlug("Catch network errors in apiFetch and throw an ApiError with status 0")).toBe(
      "catch-network-errors-in-apifetch-and-throw-an",
    );
    expect(ruleSlug("!!!")).toBe("rule");
  });
});
