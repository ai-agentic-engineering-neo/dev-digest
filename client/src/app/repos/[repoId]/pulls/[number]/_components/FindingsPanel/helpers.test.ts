import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import { visibleFindings } from "./helpers";

function createFinding(id: string, severity: FindingRecord["severity"], confidence: number): FindingRecord {
  return {
    id,
    severity,
    category: "bug",
    title: id,
    file: "src/a.ts",
    start_line: 1,
    end_line: 1,
    rationale: "",
    suggestion: null,
    confidence,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
  };
}

const FINDINGS = [
  createFinding("s-high", "SUGGESTION", 0.9),
  createFinding("w-high", "WARNING", 0.9),
  createFinding("w-low", "WARNING", 0.4),
  createFinding("c-high", "CRITICAL", 0.95),
];

const getIds = (findings: FindingRecord[]) => findings.map((finding) => finding.id);

describe("visibleFindings", () => {
  it("without a severity it keeps today's behaviour: everything, sorted by severity", () => {
    expect(getIds(visibleFindings(FINDINGS, false))).toEqual(["c-high", "w-high", "w-low", "s-high"]);
    expect(getIds(visibleFindings(FINDINGS, false, null))).toEqual(["c-high", "w-high", "w-low", "s-high"]);
  });

  it("keeps only the chosen severity", () => {
    expect(getIds(visibleFindings(FINDINGS, false, "WARNING"))).toEqual(["w-high", "w-low"]);
  });

  it("combines the severity filter with hide-low-confidence", () => {
    expect(getIds(visibleFindings(FINDINGS, true, "WARNING"))).toEqual(["w-high"]);
  });

  it("hide-low-confidence alone still works", () => {
    expect(getIds(visibleFindings(FINDINGS, true))).toEqual(["c-high", "w-high", "s-high"]);
  });
});
