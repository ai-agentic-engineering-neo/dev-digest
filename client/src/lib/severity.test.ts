import { describe, it, expect } from "vitest";
import { SEVERITIES, countBySeverity, sortBySeverity } from "./severity";

describe("SEVERITIES", () => {
  it("lists the contract's severities, most severe first", () => {
    expect(SEVERITIES).toEqual(["CRITICAL", "WARNING", "SUGGESTION"]);
  });
});

describe("countBySeverity", () => {
  it("counts each severity and gives 0 for missing ones", () => {
    const findings = [{ severity: "WARNING" as const }, { severity: "CRITICAL" as const }, { severity: "WARNING" as const }];

    expect(countBySeverity(findings)).toEqual({ CRITICAL: 1, WARNING: 2, SUGGESTION: 0 });
  });

  it("is all zeros for no findings", () => {
    expect(countBySeverity([])).toEqual({ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 });
  });
});

describe("sortBySeverity", () => {
  it("sorts most severe first, keeps order within a severity, and doesn't mutate", () => {
    const findings = [
      { id: "s1", severity: "SUGGESTION" as const },
      { id: "w1", severity: "WARNING" as const },
      { id: "c1", severity: "CRITICAL" as const },
      { id: "w2", severity: "WARNING" as const },
    ];

    const sortedIds = sortBySeverity(findings).map((finding) => finding.id);

    expect(sortedIds).toEqual(["c1", "w1", "w2", "s1"]);
    expect(findings[0]!.id).toBe("s1");
  });
});
