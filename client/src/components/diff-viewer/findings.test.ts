import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import { findingKey, mostSevere, partitionFindings, pathsWithFindings } from "./findings";

const finding = (over: Partial<FindingRecord> = {}): FindingRecord => ({
  id: "f1",
  severity: "WARNING",
  category: "bug",
  title: "t",
  file: "src/a.ts",
  start_line: 10,
  end_line: 10,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

describe("partitionFindings", () => {
  it("keys findings on rendered new-side lines and keeps off-diff ones apart", () => {
    const a = finding({ id: "a", start_line: 10 });
    const b = finding({ id: "b", start_line: 10 });
    const off = finding({ id: "off", start_line: 400 });
    const { matched, unmapped } = partitionFindings([a, b, off], new Set(["RIGHT:10", "LEFT:400"]));
    expect(findingKey(a)).toBe("RIGHT:10");
    expect(matched.get("RIGHT:10")).toEqual([a, b]);
    // LEFT:400 is an old-side line: a finding never anchors there.
    expect(unmapped).toEqual([off]);
  });
});

describe("mostSevere", () => {
  it("picks the highest level present, or null for none", () => {
    expect(mostSevere([finding({ severity: "SUGGESTION" }), finding({ severity: "CRITICAL" })])).toBe("CRITICAL");
    expect(mostSevere([finding({ severity: "SUGGESTION" }), finding({ severity: "WARNING" })])).toBe("WARNING");
    expect(mostSevere([])).toBeNull();
  });
});

describe("pathsWithFindings", () => {
  it("counts only non-dismissed findings", () => {
    const paths = pathsWithFindings([
      finding({ file: "src/a.ts" }),
      finding({ file: "src/a.ts" }),
      finding({ file: "src/b.ts", dismissed_at: "2026-12-01T10:00:00Z" }),
      finding({ file: "src/c.ts", accepted_at: "2026-12-01T10:00:00Z" }),
    ]);
    expect([...paths].sort()).toEqual(["src/a.ts", "src/c.ts"]);
  });
});
