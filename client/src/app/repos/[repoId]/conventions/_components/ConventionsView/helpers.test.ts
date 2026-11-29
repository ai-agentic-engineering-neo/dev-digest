import { describe, it, expect } from "vitest";
import type { ConventionCandidate } from "@devdigest/shared";
import { countAccepted, isNeverScanned } from "./helpers";

const c = (id: string, status: ConventionCandidate["status"]): ConventionCandidate => ({
  id,
  rule: `rule ${id}`,
  evidence_path: "src/a.ts",
  evidence_snippet: "x",
  confidence: 0.5,
  accepted: status === "accepted",
  status,
  category: null,
  evidence_start_line: 1,
  evidence_end_line: 1,
  evidence_url: null,
  created_at: "2026-11-29T10:00:00.000Z",
});

describe("countAccepted", () => {
  it("counts accepted candidates only", () => {
    expect(countAccepted([c("1", "accepted"), c("2", "rejected"), c("3", "pending"), c("4", "accepted")])).toBe(2);
    expect(countAccepted([])).toBe(0);
  });
});

describe("isNeverScanned", () => {
  it("is true only with no scan time and no items", () => {
    expect(isNeverScanned({ items: [], scanned_at: null })).toBe(true);
    expect(isNeverScanned({ items: [], scanned_at: "2026-11-29T10:00:00.000Z" })).toBe(false);
    expect(isNeverScanned({ items: [c("1", "pending")], scanned_at: null })).toBe(false);
  });
});
