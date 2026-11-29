import { describe, it, expect } from "vitest";
import type { ConventionCandidate } from "@devdigest/shared";
import { SKILL_NAME_RE } from "@/app/skills/constants";
import { acceptedCount, buildSkillDraft, sortConventions, totalCount } from "./helpers";

function candidate(o: Partial<ConventionCandidate>): ConventionCandidate {
  return {
    id: "c1",
    rule: "Error messages must start with a capital letter",
    category: "error-handling",
    evidence_path: "src/lib/api.ts",
    evidence_start_line: 10,
    evidence_end_line: 20,
    evidence_snippet: "throw new Error('Boom')",
    confidence: 0.9,
    status: "pending",
    ...o,
  };
}

describe("acceptedCount / totalCount", () => {
  it("counts accepted candidates and the total", () => {
    const list = [
      candidate({ id: "1", status: "accepted" }),
      candidate({ id: "2", status: "pending" }),
      candidate({ id: "3", status: "rejected" }),
      candidate({ id: "4", status: "accepted" }),
    ];
    expect(acceptedCount(list)).toBe(2);
    expect(totalCount(list)).toBe(4);
  });

  it("is zero for an empty list", () => {
    expect(acceptedCount([])).toBe(0);
    expect(totalCount([])).toBe(0);
  });
});

describe("sortConventions", () => {
  it("orders pending before accepted before rejected, by confidence desc within a status", () => {
    const low = candidate({ id: "low-pending", status: "pending", confidence: 0.5 });
    const high = candidate({ id: "high-pending", status: "pending", confidence: 0.95 });
    const accepted = candidate({ id: "accepted", status: "accepted", confidence: 0.99 });
    const rejected = candidate({ id: "rejected", status: "rejected", confidence: 0.99 });
    const sorted = sortConventions([accepted, rejected, low, high]);
    expect(sorted.map((c) => c.id)).toEqual(["high-pending", "low-pending", "accepted", "rejected"]);
  });

  it("is a stable sort (does not reorder equal-rank candidates)", () => {
    const a = candidate({ id: "a", status: "pending", confidence: 0.8 });
    const b = candidate({ id: "b", status: "pending", confidence: 0.8 });
    const c = candidate({ id: "c", status: "pending", confidence: 0.8 });
    expect(sortConventions([a, b, c]).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the input array", () => {
    const list = [candidate({ id: "1", status: "rejected" }), candidate({ id: "2", status: "pending" })];
    const copy = [...list];
    sortConventions(list);
    expect(list).toEqual(copy);
  });
});

describe("buildSkillDraft", () => {
  it("slugifies the repo name into a name matching SKILL_NAME_RE", () => {
    const { draft } = buildSkillDraft("Acme Corp/My-Repo!!", []);
    expect(draft.name).toMatch(SKILL_NAME_RE);
    expect(draft.name).toBe("acme-corp-my-repo-conventions");
  });

  it("interpolates the accepted count and repo name into the description", () => {
    const accepted = [candidate({ id: "1" }), candidate({ id: "2" })];
    const { draft } = buildSkillDraft("my-org/my-repo", accepted);
    expect(draft.description).toBe("2 house conventions extracted from my-org/my-repo");
  });

  it("defaults the type to convention", () => {
    const { draft } = buildSkillDraft("my-repo", []);
    expect(draft.type).toBe("convention");
  });

  it("writes one ## <slug> section per accepted rule with its path:a-b line and fenced snippet, plus evidence_files", () => {
    const c1 = candidate({
      id: "1",
      rule: "Use camelCase for variables",
      evidence_path: "src/a.ts",
      evidence_start_line: 3,
      evidence_end_line: 7,
      evidence_snippet: "const fooBar = 1;",
    });
    const c2 = candidate({
      id: "2",
      rule: "Errors must be typed",
      evidence_path: "src/b.ts",
      evidence_start_line: 40,
      evidence_end_line: 42,
      evidence_snippet: "class MyError extends Error {}",
    });
    const { draft, evidence_files } = buildSkillDraft("my-repo", [c1, c2]);

    expect(draft.body).toContain("## use-camelcase-for-variables");
    expect(draft.body).toContain("Use camelCase for variables");
    expect(draft.body).toContain("Detected in `src/a.ts:3-7`:");
    expect(draft.body).toContain("const fooBar = 1;");

    expect(draft.body).toContain("## errors-must-be-typed");
    expect(draft.body).toContain("Detected in `src/b.ts:40-42`:");
    expect(draft.body).toContain("class MyError extends Error {}");

    // Fenced snippet blocks.
    expect(draft.body.match(/```/g)?.length).toBe(4);

    expect(evidence_files).toEqual(["src/a.ts:3-7", "src/b.ts:40-42"]);
  });

  it("uses a longer fence when the snippet itself contains a triple-backtick sequence", () => {
    const c1 = candidate({
      id: "1",
      rule: "Document examples in fenced code blocks",
      evidence_path: "src/docs.ts",
      evidence_start_line: 1,
      evidence_end_line: 3,
      evidence_snippet: "/**\n * ```ts\n * const x = 1;\n * ```\n */",
    });
    const { draft } = buildSkillDraft("my-repo", [c1]);

    // The fence must be longer than any backtick run inside the snippet, so
    // the embedded ``` can't prematurely close it.
    expect(draft.body).toContain("````\n/**\n * ```ts\n * const x = 1;\n * ```\n */\n````");
  });

  it("still produces a valid name and empty-rule body with zero accepted candidates", () => {
    const { draft, evidence_files } = buildSkillDraft("my-repo", []);
    expect(draft.name).toMatch(SKILL_NAME_RE);
    expect(evidence_files).toEqual([]);
    expect(draft.body).toContain("# Conventions extracted from my-repo");
  });
});
