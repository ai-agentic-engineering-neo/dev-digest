import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiffResponse } from "@devdigest/shared";
import { diffTotals, filesWithFindings, orderBySmartDiff, selectDiffFindings } from "./helpers";

const file = (path: string, additions = 1, deletions = 0): PrFile => ({ path, additions, deletions, patch: null });

const smart = (groups: Array<[SmartDiffResponse["groups"][number]["role"], string[]]>): SmartDiffResponse => ({
  groups: groups.map(([role, paths]) => ({
    role,
    files: paths.map((path) => ({ path, additions: 1, deletions: 0, finding_lines: [] })),
  })),
  split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] },
});

const finding = (id: string, over: Partial<FindingRecord> = {}): FindingRecord => ({
  id,
  severity: "WARNING",
  category: "bug",
  title: id,
  file: "src/a.ts",
  start_line: 1,
  end_line: 1,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

const review = (id: string, agentId: string | null, createdAt: string, findings: FindingRecord[], kind: ReviewRecord["kind"] = "review"): ReviewRecord => ({
  id,
  pr_id: "pr1",
  agent_id: agentId,
  run_id: null,
  kind,
  verdict: null,
  summary: null,
  score: null,
  model: null,
  created_at: createdAt,
  findings,
});

describe("orderBySmartDiff", () => {
  const files = [file("README.md"), file("src/b.ts"), file("yarn.lock"), file("src/a.test.ts"), file("src/a.ts")];

  it("orders groups by role and keeps the PR's file order inside a group", () => {
    // The server lists core files in a different order: the PR order wins.
    const groups = orderBySmartDiff(
      files,
      smart([
        ["boilerplate", ["yarn.lock"]],
        ["core", ["src/a.ts", "src/b.ts"]],
        ["docs", ["README.md"]],
        ["tests", ["src/a.test.ts"]],
      ]),
    );
    expect(groups?.map((g) => g.role)).toEqual(["core", "tests", "docs", "boilerplate"]);
    expect(groups?.[0]!.files.map((f) => f.path)).toEqual(["src/b.ts", "src/a.ts"]);
  });

  it("returns null without a smart diff or when it misses a file", () => {
    expect(orderBySmartDiff(files, undefined)).toBeNull();
    expect(orderBySmartDiff(files, smart([["core", ["src/a.ts", "src/b.ts"]]]))).toBeNull();
  });
});

describe("selectDiffFindings (Rule L)", () => {
  it("keeps the latest review per agent, counts a null agent alone and skips summaries", () => {
    const out = selectDiffFindings([
      review("old", "agent-a", "2026-12-01T09:00:00Z", [finding("old-f")]),
      review("new", "agent-a", "2026-12-01T10:00:00Z", [finding("new-f"), finding("dismissed-f", { dismissed_at: "x" })]),
      review("b", "agent-b", "2026-12-01T08:00:00Z", [finding("b-f")]),
      review("n1", null, "2026-12-01T07:00:00Z", [finding("n1-f")]),
      review("n2", null, "2026-12-01T06:00:00Z", [finding("n2-f")]),
      review("sum", "agent-b", "2026-12-01T11:00:00Z", [finding("sum-f")], "summary"),
    ]);
    expect(out.map((f) => f.id).sort()).toEqual(["b-f", "dismissed-f", "n1-f", "n2-f", "new-f"]);
  });

  it("lets a newer review without findings hide the agent's older findings", () => {
    const out = selectDiffFindings([
      review("new", "agent-a", "2026-12-01T10:00:00Z", []),
      review("old", "agent-a", "2026-12-01T09:00:00Z", [finding("old-f")]),
    ]);
    expect(out).toEqual([]);
  });

  it("breaks a created_at tie by the higher review id, like the server", () => {
    const at = "2026-12-01T10:00:00Z";
    const forward = selectDiffFindings([
      review("r-a", "agent-a", at, [finding("a-f")]),
      review("r-b", "agent-a", at, [finding("b-f")]),
    ]);
    const reversed = selectDiffFindings([
      review("r-b", "agent-a", at, [finding("b-f")]),
      review("r-a", "agent-a", at, [finding("a-f")]),
    ]);
    expect(forward.map((f) => f.id)).toEqual(["b-f"]);
    expect(reversed.map((f) => f.id)).toEqual(["b-f"]);
  });
});

describe("filesWithFindings / diffTotals", () => {
  it("counts files, not findings, and sums the line stats", () => {
    const files = [file("src/a.ts", 10, 2), file("src/b.ts", 3, 4), file("src/c.ts", 0, 1)];
    expect(filesWithFindings(files, new Set(["src/a.ts", "src/c.ts", "elsewhere.ts"]))).toBe(2);
    expect(diffTotals(files)).toEqual({ additions: 13, deletions: 7 });
  });
});
