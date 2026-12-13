import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import type { FindingRecord } from "@devdigest/shared";
import { blockerCount, briefErrorKind, contentKeys, missingNotes, openLabel, parseRiskRef } from "./helpers";

describe("parseRiskRef", () => {
  it("client AC-18: takes the start of N and N-M as the line, none for a bare path", () => {
    expect(parseRiskRef("src/a.ts:12-18")).toEqual({ file: "src/a.ts", line: 12 });
    expect(parseRiskRef("src/a.ts:12")).toEqual({ file: "src/a.ts", line: 12 });
    expect(parseRiskRef("package.json")).toEqual({ file: "package.json", line: null });
  });

  it("client AC-18: a suffix that is not a line number stays part of the path (weird:x)", () => {
    expect(parseRiskRef("weird:x")).toEqual({ file: "weird:x", line: null });
    expect(parseRiskRef("src/a.ts:0")).toEqual({ file: "src/a.ts:0", line: null });
    expect(parseRiskRef("src/a.ts:9-3")).toEqual({ file: "src/a.ts:9-3", line: null });
  });
});

describe("missingNotes", () => {
  it("client AC-12: maps known values to their own phrase, in order, missing before trimmed", () => {
    const notes = missingNotes(
      ["blast:index_failed", "blast:index_partial", "blast:caller_limit"],
      ["hunk_ranges", "blast_symbols"],
    );
    expect(notes.map((n) => n.key)).toEqual([
      expect.stringMatching(/blastIndexFailed$/),
      expect.stringMatching(/blastIndexPartial$/),
      expect.stringMatching(/blastCallerLimit$/),
      expect.stringMatching(/hunkRanges$/),
      expect.stringMatching(/blastSymbols$/),
    ]);
  });

  it("client AC-12: a value outside the fixed lists gets the generic phrase with input and reason", () => {
    const [note] = missingNotes(["x:unknown"], []);
    expect(note?.key).toMatch(/generic$/);
    expect(note?.values).toMatchObject({ input: "x", reason: "unknown" });
  });

  it("client AC-12: no missing and no trimmed values give no notes", () => {
    expect(missingNotes([], [])).toEqual([]);
  });
});

describe("briefErrorKind", () => {
  it("client AC-24: only the not_configured code is its own kind", () => {
    expect(briefErrorKind(new ApiError("no key", 409, "not_configured"))).toBe("not_configured");
    expect(briefErrorKind(new ApiError("boom", 502, "brief_failed"))).toBe("failed");
    expect(briefErrorKind(new Error("network"))).toBe("failed");
  });
});

describe("openLabel", () => {
  it("uses the whole-file phrase for a null line and the line phrase for a number", () => {
    expect(openLabel("a.ts", null)).toEqual({ key: "card.openFile", values: { file: "a.ts" } });
    expect(openLabel("a.ts", 7)).toEqual({ key: "card.openAt", values: { file: "a.ts", line: 7 } });
  });
});

describe("blockerCount", () => {
  it("counts undismissed CRITICAL findings only", () => {
    const f = (severity: string, dismissed_at: string | null) => ({ severity, dismissed_at }) as FindingRecord;
    expect(blockerCount([f("CRITICAL", null), f("CRITICAL", "2026-12-01"), f("WARNING", null)])).toBe(1);
  });
});

describe("contentKeys", () => {
  it("keeps unique contents as they are and tells duplicates apart", () => {
    expect(contentKeys(["a", "b", "a"])).toEqual(["a", "b", "a#1"]);
  });
});
