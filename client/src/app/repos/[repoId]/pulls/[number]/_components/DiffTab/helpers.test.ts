import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, SmartDiff } from "@devdigest/shared";
import { buildRenderGroups } from "./helpers";

const f = (path: string): PrFile => ({ path, additions: 1, deletions: 0, patch: null });
const sf = (path: string, finding_lines: number[] = []) => ({ path, additions: 1, deletions: 0, finding_lines });
const finding = (file: string, severity: FindingRecord["severity"], dismissed = false): FindingRecord => ({
  id: `${file}-${severity}`,
  severity,
  category: "bug",
  title: "t",
  file,
  start_line: 1,
  end_line: 1,
  rationale: "r",
  confidence: 0.5,
  review_id: "r",
  accepted_at: null,
  dismissed_at: dismissed ? "2026-01-01" : null,
});

const smart: SmartDiff = {
  groups: [
    { role: "core", files: [sf("a.ts", [1, 2]), sf("b.ts")] },
    { role: "tests", files: [] },
    { role: "wiring", files: [] },
    { role: "docs", files: [sf("README.md", [3])] },
    { role: "boilerplate", files: [sf("yarn.lock")] },
  ],
  split_suggestion: { too_big: false, total_lines: 5, proposed_splits: [] },
};

describe("buildRenderGroups", () => {
  it("returns five groups in role order, docs/boilerplate closed, counting files not findings", () => {
    const groups = buildRenderGroups(
      smart,
      [f("yarn.lock"), f("README.md"), f("b.ts"), f("a.ts")],
      [finding("a.ts", "WARNING"), finding("a.ts", "CRITICAL"), finding("README.md", "SUGGESTION", true)],
    );
    expect(groups.map((g) => g.role)).toEqual(["core", "tests", "wiring", "docs", "boilerplate"]);
    expect(groups.map((g) => g.defaultOpen)).toEqual([true, true, true, false, false]);
    // two findings in one file → 1; the file list follows the server's grouping order
    expect(groups[0]!.filesWithFindings).toBe(1);
    expect(groups[0]!.files.map((x) => x.path)).toEqual(["a.ts", "b.ts"]);
    expect(groups[0]!.severity).toBe("CRITICAL");
    expect(groups[3]!.filesWithFindings).toBe(1);
    expect(groups[3]!.severity).toBeNull(); // only a dismissed finding
  });

  it("puts files missing from the smart-diff response into core", () => {
    const groups = buildRenderGroups(smart, [f("a.ts"), f("b.ts"), f("new.ts")], []);
    expect(groups[0]!.files.map((x) => x.path)).toEqual(["a.ts", "b.ts", "new.ts"]);
  });
});
