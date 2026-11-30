import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import { highestSeverity, partitionFindings } from "./helpers";

function finding(over: Partial<FindingRecord>): FindingRecord {
  return {
    id: "f",
    severity: "WARNING",
    category: "bug",
    title: "t",
    file: "src/a.ts",
    start_line: 1,
    end_line: 1,
    rationale: "r",
    confidence: 0.5,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
    ...over,
  };
}

describe("highestSeverity", () => {
  it("picks the top severity among non-dismissed findings; null when none count", () => {
    expect(
      highestSeverity([
        finding({ id: "1", severity: "SUGGESTION" }),
        finding({ id: "2", severity: "CRITICAL", dismissed_at: "2026-01-01" }),
        finding({ id: "3", severity: "WARNING" }),
      ]),
    ).toBe("WARNING");
    expect(highestSeverity([finding({ dismissed_at: "2026-01-01" })])).toBeNull();
    expect(highestSeverity([])).toBeNull();
  });
});

describe("partitionFindings", () => {
  it("anchors findings to rendered RIGHT lines, sends the rest off-patch, highest severity first", () => {
    const { matched, offPatch } = partitionFindings(
      [
        finding({ id: "a", severity: "SUGGESTION", start_line: 2 }),
        finding({ id: "b", severity: "CRITICAL", start_line: 2 }),
        finding({ id: "c", start_line: 99 }),
      ],
      new Set(["RIGHT:2", "RIGHT:3"]),
    );
    expect(matched.get("RIGHT:2")!.map((f) => f.id)).toEqual(["b", "a"]);
    expect(offPatch.map((f) => f.id)).toEqual(["c"]);
  });
});
