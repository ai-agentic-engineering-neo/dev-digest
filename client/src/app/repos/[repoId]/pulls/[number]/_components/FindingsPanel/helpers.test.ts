import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import { filterBySeverity, visibleFindings } from "./helpers";

const make = (id: string, severity: FindingRecord["severity"], confidence = 0.9): FindingRecord => ({
  id,
  severity,
  category: "bug",
  title: `Finding ${id}`,
  file: "src/a.ts",
  start_line: 1,
  end_line: 1,
  rationale: "r",
  suggestion: null,
  confidence,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
});

describe("filterBySeverity", () => {
  const list = [make("a", "CRITICAL"), make("b", "WARNING"), make("c", "SUGGESTION")];

  it("passes the list through when severity is null", () => {
    expect(filterBySeverity(list, null)).toBe(list);
  });

  it("keeps only the requested level", () => {
    expect(filterBySeverity(list, "WARNING").map((f) => f.id)).toEqual(["b"]);
  });

  it("combines with hide-low-confidence", () => {
    const withLow = [...list, make("d", "WARNING", 0.3)];
    const shown = filterBySeverity(visibleFindings(withLow, true), "WARNING");
    expect(shown.map((f) => f.id)).toEqual(["b"]);
  });
});
