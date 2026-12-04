import { describe, it, expect } from "vitest";
import type { FindingRecord, ReviewRecord, SmartDiffGroup } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import {
  buildFindingIndex,
  joinGroups,
  openFilesByGroup,
  openFindingPaths,
  revisionMatches,
  selectRelevantFindings,
  isVisibleInline,
} from "./helpers";

const SHA = "sha-1";

function finding(over: Partial<FindingRecord> = {}): FindingRecord {
  return {
    id: "f1",
    severity: "WARNING",
    category: "bug",
    title: "t",
    file: "src/a.ts",
    start_line: 11,
    end_line: 11,
    rationale: "r",
    confidence: 0.9,
    review_id: "rv1",
    accepted_at: null,
    dismissed_at: null,
    ...over,
  } as FindingRecord;
}

function review(over: Partial<ReviewRecord> & { findings?: FindingRecord[] } = {}): ReviewRecord {
  return {
    id: "rv1",
    pr_id: "p",
    agent_id: "a1",
    run_id: null,
    kind: "review",
    verdict: null,
    summary: null,
    score: null,
    model: null,
    head_sha: SHA,
    created_at: "2026-01-02T00:00:00Z",
    findings: [finding()],
    ...over,
  } as ReviewRecord;
}

const PATCH = ["@@ -10,3 +10,3 @@", " keep", "-removed", "+added", " tail"].join("\n");
const file = (over: Partial<PrFile> = {}): PrFile => ({ path: "src/a.ts", additions: 1, deletions: 1, patch: PATCH, ...over });
const paths = new Set(["src/a.ts", "src/b.ts"]);

describe("selectRelevantFindings", () => {
  it("takes the latest review per agent before the SHA filter; NULL / mismatch contribute nothing", () => {
    const reviews = [
      review({ id: "old", agent_id: "a1", created_at: "2026-01-01T00:00:00Z", findings: [finding({ id: "old-f" })] }),
      review({ id: "new", agent_id: "a1", created_at: "2026-01-03T00:00:00Z", head_sha: "other", findings: [finding({ id: "new-f" })] }),
      review({ id: "ok", agent_id: "a2", findings: [finding({ id: "ok-f" })] }),
      review({ id: "legacy", agent_id: "a3", head_sha: null, findings: [finding({ id: "legacy-f" })] }),
      review({ id: "sum", agent_id: "a2", kind: "summary", created_at: "2026-02-01T00:00:00Z", findings: [finding({ id: "sum-f" })] }),
    ];
    expect(selectRelevantFindings(reviews, SHA, paths).map((f) => f.id)).toEqual(["ok-f"]);
    expect(selectRelevantFindings(reviews, null, paths)).toEqual([]);
  });

  it("breaks created_at ties by id and drops files outside the PR", () => {
    const reviews = [
      review({ id: "a", findings: [finding({ id: "fa" })] }),
      review({ id: "b", findings: [finding({ id: "fb" }), finding({ id: "fx", file: "elsewhere.ts" })] }),
    ];
    expect(selectRelevantFindings(reviews, SHA, paths).map((f) => f.id)).toEqual(["fb"]);
  });

  it("all NULL-agent reviews share ONE bucket, like the server's DISTINCT ON", () => {
    const reviews = [
      review({ id: "n-old", agent_id: null, created_at: "2026-01-01T00:00:00Z", findings: [finding({ id: "n-old-f" })] }),
      review({ id: "n-new", agent_id: null, created_at: "2026-01-03T00:00:00Z", findings: [finding({ id: "n-new-f" })] }),
    ];
    expect(selectRelevantFindings(reviews, SHA, paths).map((f) => f.id)).toEqual(["n-new-f"]);
  });

  it("dismissed is hidden inline; accepted is visible but not open", () => {
    const dismissed = finding({ id: "d", dismissed_at: "x" });
    const accepted = finding({ id: "a", accepted_at: "x", file: "src/b.ts" });
    expect(isVisibleInline(dismissed)).toBe(false);
    expect(isVisibleInline(accepted)).toBe(true);
    expect([...openFindingPaths([dismissed, accepted])]).toEqual([]);
  });
});

describe("groups", () => {
  const groups: SmartDiffGroup[] = [
    { role: "core", files: [{ path: "src/a.ts", additions: 1, deletions: 1, finding_lines: [] }] },
    { role: "tests", files: [{ path: "src/b.ts", additions: 1, deletions: 1, finding_lines: [] }] },
    { role: "wiring", files: [] },
    { role: "docs", files: [] },
    { role: "boilerplate", files: [] },
  ];
  it("counts distinct files (3 findings in 1 file → 1) and falls back to core for unknown paths", () => {
    const joined = joinGroups(groups, [file(), file({ path: "src/b.ts" }), file({ path: "src/new.ts" })]);
    expect(joined.map((g) => g.files.map((f) => f.path))).toEqual([["src/a.ts", "src/new.ts"], ["src/b.ts"], [], [], []]);
    const fs = [finding({ id: "1" }), finding({ id: "2" }), finding({ id: "3", start_line: 12 })];
    expect(openFilesByGroup(joined, fs)).toEqual({ core: 1, tests: 0, wiring: 0, docs: 0, boilerplate: 0 });
  });
});

describe("buildFindingIndex", () => {
  it("anchors add/ctx new-side lines; deleted / unrendered lines go to the end of the file", () => {
    // new side: ctx 10, add 11, ctx 12. old-only line 11 (del) must never anchor.
    const idx = buildFindingIndex(
      [finding({ id: "add", start_line: 11 }), finding({ id: "far", start_line: 99 }), finding({ id: "o", file: "src/b.ts" })],
      file(),
    );
    expect([...idx.byLine.keys()]).toEqual([11]);
    expect(idx.unmatched.map((f) => f.id)).toEqual(["far"]);
    expect(buildFindingIndex([finding()], file({ patch: null })).unmatched).toHaveLength(1);
    const delOnly = file({ patch: ["@@ -5,1 +5,0 @@", "-gone"].join("\n") });
    expect(buildFindingIndex([finding({ start_line: 5 })], delOnly).unmatched).toHaveLength(1);
  });
});

describe("revisionMatches", () => {
  it("requires both revisions and equality", () => {
    expect(revisionMatches("a", "a")).toBe(true);
    expect(revisionMatches("a", "b")).toBe(false);
    expect(revisionMatches(null, "a")).toBe(false);
    expect(revisionMatches(undefined, undefined)).toBe(false);
  });
});
