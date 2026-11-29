import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import { countFilesWithFindings, groupFiles, latestFindings } from "./helpers";

const finding = (id: string, extra: Partial<FindingRecord> = {}) =>
  ({ id, file: "a.ts", start_line: 1, dismissed_at: null, ...extra }) as FindingRecord;
const review = (agent_id: string | null, findings: FindingRecord[]) =>
  ({ agent_id, findings }) as ReviewRecord;
const file = (path: string): PrFile => ({ path, additions: 1, deletions: 0 });

describe("latestFindings", () => {
  it("keeps only the latest review of each agent", () => {
    const out = latestFindings([
      review("one", [finding("new")]),
      review("one", [finding("old")]),
      review("two", [finding("other")]),
      review(null, [finding("orphan")]),
    ]);
    expect(out.map((f) => f.id)).toEqual(["new", "other"]);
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
