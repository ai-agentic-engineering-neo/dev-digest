import { describe, expect, it } from "vitest";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import {
  bucketByRole,
  defaultShown,
  diffBodyMode,
  filesWithFindingsCount,
  findingsInFiles,
  groupHoldsFocus,
  hasAnyReview,
  firstSeverityIn,
  isGroupOpenByDefault,
  visibilityToggle,
} from "./helpers";

const file = (path: string): PrFile => ({ path, additions: 1, deletions: 0, patch: null });
const finding = (id: string, path: string, severity: FindingRecord["severity"] = "WARNING"): FindingRecord => ({
  id,
  severity,
  category: "bug",
  title: id,
  file: path,
  start_line: 1,
  end_line: 1,
  rationale: "r",
  confidence: 0.9,
  review_id: "rv",
  accepted_at: null,
  dismissed_at: null,
});
const smartDiff = (roles: Partial<Record<SmartDiffRole, string[]>>): SmartDiff => ({
  groups: (["core", "tests", "wiring", "docs", "boilerplate"] as const).map((role) => ({
    role,
    files: (roles[role] ?? []).map((path) => ({ path, additions: 1, deletions: 0, finding_lines: [] })),
  })),
  split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] },
});

describe("bucketByRole", () => {
  const files = [file("README.md"), file("src/b.ts"), file("src/a.ts"), file("src/a.test.ts"), file("new.ts")];
  const sd = smartDiff({
    core: ["src/a.ts", "src/b.ts"],
    tests: ["src/a.test.ts"],
    docs: ["README.md"],
  });

  it("keeps five groups in the response order, GitHub order inside, empty ones included", () => {
    const buckets = bucketByRole(files, sd);
    expect(buckets.map((b) => b.role)).toEqual(["core", "tests", "wiring", "docs", "boilerplate"]);
    expect(buckets[0]!.files.map((f) => f.path)).toEqual(["src/b.ts", "src/a.ts", "new.ts"]);
    expect(buckets[2]!.files).toEqual([]);
    expect(buckets[4]!.files).toEqual([]);
  });

  it("puts a file missing from the response into core", () => {
    expect(bucketByRole([file("new.ts")], smartDiff({}))[0]!.files.map((f) => f.path)).toEqual(["new.ts"]);
  });

  it("keeps a file whose role has no group, adding that group at the end", () => {
    const noCore: SmartDiff = { ...smartDiff({}), groups: smartDiff({}).groups.filter((g) => g.role !== "core") };
    const buckets = bucketByRole([file("new.ts")], noCore);
    expect(buckets.map((b) => b.role)).toEqual(["tests", "wiring", "docs", "boilerplate", "core"]);
    expect(buckets[4]!.files.map((f) => f.path)).toEqual(["new.ts"]);
  });

  it("takes the group order from the response", () => {
    const reversed: SmartDiff = { ...sd, groups: [...sd.groups].reverse() };
    expect(bucketByRole(files, reversed).map((b) => b.role)[0]).toBe("boilerplate");
  });
});

describe("findings helpers", () => {
  const files = [file("a.ts"), file("b.ts")];
  const findings = [finding("f1", "b.ts", "CRITICAL"), finding("f2", "gone.ts"), finding("f3", "a.ts"), finding("f4", "b.ts")];

  it("drops findings for files that are not in the PR, keeping order", () => {
    expect(findingsInFiles(findings, files).map((f) => f.id)).toEqual(["f1", "f3", "f4"]);
  });

  it("counts files, not findings", () => {
    expect(filesWithFindingsCount(files, findingsInFiles(findings, files))).toBe(2);
    expect(filesWithFindingsCount([file("c.ts")], findings)).toBe(0);
  });

  it("takes the severity of the first finding in the files", () => {
    expect(firstSeverityIn(files, findings)).toBe("CRITICAL");
    expect(firstSeverityIn([file("a.ts")], findings)).toBe("WARNING");
    expect(firstSeverityIn([file("c.ts")], findings)).toBeNull();
  });
});

describe("isGroupOpenByDefault", () => {
  it("opens core, tests and wiring; docs and boilerplate only with a finding", () => {
    expect(isGroupOpenByDefault("core", false)).toBe(true);
    expect(isGroupOpenByDefault("tests", false)).toBe(true);
    expect(isGroupOpenByDefault("wiring", false)).toBe(true);
    expect(isGroupOpenByDefault("docs", false)).toBe(false);
    expect(isGroupOpenByDefault("boilerplate", false)).toBe(false);
    expect(isGroupOpenByDefault("boilerplate", true)).toBe(true);
  });
});

describe("visibilityToggle", () => {
  it("picks the key and values for comments only, findings only and both", () => {
    expect(visibilityToggle(2, 0, true)).toEqual({ key: "visibility.hideComments", values: { count: 2 } });
    expect(visibilityToggle(0, 3, false)).toEqual({ key: "visibility.showFindings", values: { count: 3 } });
    expect(visibilityToggle(2, 3, true)).toEqual({
      key: "visibility.hideBoth",
      values: { comments: 2, findings: 3 },
    });
    expect(visibilityToggle(2, 3, false)?.key).toBe("visibility.showBoth");
  });

  it("is null when there is nothing to hide", () => {
    expect(visibilityToggle(0, 0, true)).toBeNull();
  });
});

describe("defaultShown", () => {
  it("shows with findings, hides without, and the user's choice wins", () => {
    expect(defaultShown(null, 1)).toBe(true);
    expect(defaultShown(null, 0)).toBe(false);
    expect(defaultShown(false, 5)).toBe(false);
    expect(defaultShown(true, 0)).toBe(true);
  });
});

describe("hasAnyReview", () => {
  const rv = (kind: ReviewRecord["kind"]) => ({ kind });

  it("is true only for a review of kind review", () => {
    expect(hasAnyReview([rv("summary"), rv("review")])).toBe(true);
    expect(hasAnyReview([rv("summary")])).toBe(false);
    expect(hasAnyReview([])).toBe(false);
  });
});

describe("diffBodyMode", () => {
  const ok = { loading: false, error: false, hasRoles: true };

  it("groups in smart order once the roles are there", () => {
    expect(diffBodyMode("smart", ok)).toBe("grouped");
  });

  it("shows the placeholder only while loading in smart order", () => {
    expect(diffBodyMode("smart", { ...ok, loading: true, hasRoles: false })).toBe("placeholder");
    expect(diffBodyMode("original", { ...ok, loading: true, hasRoles: false })).toBe("flat");
  });

  it("is flat in original order, on error and without roles", () => {
    expect(diffBodyMode("original", ok)).toBe("flat");
    expect(diffBodyMode("smart", { ...ok, error: true })).toBe("flat");
    expect(diffBodyMode("smart", { ...ok, hasRoles: false })).toBe("flat");
  });
});

describe("groupHoldsFocus", () => {
  it("is true only when the focused file is in the group", () => {
    expect(groupHoldsFocus([file("a.ts"), file("b.ts")], { path: "b.ts" } as never)).toBe(true);
    expect(groupHoldsFocus([file("a.ts")], { path: "z.ts" } as never)).toBe(false);
    expect(groupHoldsFocus([file("a.ts")], null)).toBe(false);
  });
});
