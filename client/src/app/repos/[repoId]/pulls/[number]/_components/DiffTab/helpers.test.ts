import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import { LATEST_REVIEW_CASES } from "../../../../../../../../../server/test/fixtures/latest-review-cases";
import {
  countFilesWithFindings,
  groupFiles,
  groupOpensByDefault,
  latestFindings,
  roleOfPath,
} from "./helpers";

const finding = (id: string, extra: Partial<FindingRecord> = {}) =>
  ({ id, file: "a.ts", start_line: 1, dismissed_at: null, ...extra }) as FindingRecord;
const file = (path: string): PrFile => ({ path, additions: 1, deletions: 0 });

describe("latestFindings", () => {
  // The same table as the server's `pickLatestReviews`; each review holds one finding named after it.
  it.each(LATEST_REVIEW_CASES)("$name", ({ reviews, picked }) => {
    const records = reviews.map(
      (r) => ({ id: r.id, agent_id: r.agentId, kind: r.kind, findings: [finding(r.id)] }) as ReviewRecord,
    );
    expect(latestFindings(records).map((f) => f.id)).toEqual(picked);
  });
});

describe("countFilesWithFindings", () => {
  it("counts files, not findings, and ignores dismissed ones", () => {
    const findings = [
      finding("1"),
      finding("2"),
      finding("3", { file: "b.ts", dismissed_at: "2026-01-01" }),
    ];
    expect(countFilesWithFindings([file("a.ts"), file("b.ts")], findings)).toBe(1);
  });
});

describe("groupOpensByDefault", () => {
  const files = [file("a.ts"), file("b.ts")];
  const open = [finding("1", { file: "b.ts" })];
  const accepted = [finding("1", { accepted_at: "2026-01-01" })];
  const dismissed = [finding("1", { dismissed_at: "2026-01-01" })];
  const elsewhere = [finding("1", { file: "other.ts" })];

  it.each([
    ["core", "no findings", [], true],
    ["tests", "no findings", [], true],
    ["wiring", "no findings", [], true],
    ["core", "only dismissed findings", dismissed, true],
    ["docs", "no findings", [], false],
    ["docs", "an open finding on one of its files", open, true],
    ["docs", "an accepted finding", accepted, true],
    ["docs", "only dismissed findings", dismissed, false],
    ["docs", "an open finding on a file outside the group", elsewhere, false],
    ["boilerplate", "no findings", [], false],
    ["boilerplate", "an open finding on one of its files", open, true],
    ["boilerplate", "only dismissed findings", dismissed, false],
  ] as const)("%s with %s", (role, _name, findings, expected) => {
    expect(groupOpensByDefault(role, files, [...findings])).toBe(expected);
  });
});

describe("roleOfPath", () => {
  const smartDiff = {
    groups: [
      { role: "core", files: [{ path: "a.ts" }] },
      { role: "docs", files: [{ path: "README.md" }, { path: "docs/x.md" }] },
    ],
  } as SmartDiff;

  it("answers the role of the group that lists the path", () => {
    expect(roleOfPath(smartDiff, "a.ts")).toBe("core");
    expect(roleOfPath(smartDiff, "docs/x.md")).toBe("docs");
  });

  it("answers null while there is no grouping", () => {
    expect(roleOfPath(undefined, "a.ts")).toBeNull();
  });
});

describe("groupFiles", () => {
  it("follows the response order and puts unlisted files in core", () => {
    const smartDiff = {
      groups: [
        { role: "core", files: [{ path: "a.ts" }] },
        { role: "boilerplate", files: [{ path: "pnpm-lock.yaml" }] },
      ],
    } as SmartDiff;
    const out = groupFiles([file("pnpm-lock.yaml"), file("new.ts"), file("a.ts")], smartDiff);
    expect(out.map((g) => g.files.map((f) => f.path))).toEqual([
      ["a.ts", "new.ts"],
      ["pnpm-lock.yaml"],
    ]);
  });
});
