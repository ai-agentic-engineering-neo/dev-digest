/* The default open state of a file card: a finding that is not dismissed opens it, otherwise
   the size rule decides. */
import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "./constants";
import { opensByDefault } from "./open-state";

const AT = "2026-11-30T00:00:00Z";

const finding = (extra: Partial<FindingRecord> = {}) =>
  ({ id: "f1", file: "a.ts", start_line: 1, accepted_at: null, dismissed_at: null, ...extra }) as FindingRecord;

/** `a.ts` with this many changed lines, split between additions and deletions. */
const sized = (lines: number): PrFile => ({
  path: "a.ts",
  additions: lines - 80,
  deletions: 80,
});

const FINDINGS: Record<string, FindingRecord[]> = {
  "no findings": [],
  "an open finding": [finding()],
  "an accepted finding": [finding({ accepted_at: AT })],
  "only dismissed findings": [finding({ dismissed_at: AT }), finding({ id: "f2", dismissed_at: AT })],
  "a dismissed and an open finding": [finding({ dismissed_at: AT }), finding({ id: "f2" })],
  "an open finding on another file": [finding({ file: "b.ts" })],
};

describe("opensByDefault", () => {
  it.each([
    [AUTO_EXPAND_MAX_LINES, "no findings", true],
    [AUTO_EXPAND_MAX_LINES, "an open finding", true],
    [AUTO_EXPAND_MAX_LINES, "an accepted finding", true],
    [AUTO_EXPAND_MAX_LINES, "only dismissed findings", true],
    [AUTO_EXPAND_MAX_LINES, "a dismissed and an open finding", true],
    [AUTO_EXPAND_MAX_LINES, "an open finding on another file", true],
    [AUTO_EXPAND_MAX_LINES + 1, "no findings", false],
    [AUTO_EXPAND_MAX_LINES + 1, "an open finding", true],
    [AUTO_EXPAND_MAX_LINES + 1, "an accepted finding", true],
    [AUTO_EXPAND_MAX_LINES + 1, "only dismissed findings", false],
    [AUTO_EXPAND_MAX_LINES + 1, "a dismissed and an open finding", true],
    [AUTO_EXPAND_MAX_LINES + 1, "an open finding on another file", false],
  ])("%i changed lines with %s: %s", (lines, kind, open) => {
    expect(opensByDefault(sized(lines), FINDINGS[kind])).toBe(open);
  });

  it("applies the size rule alone when no findings are passed", () => {
    expect(opensByDefault(sized(AUTO_EXPAND_MAX_LINES))).toBe(true);
    expect(opensByDefault(sized(AUTO_EXPAND_MAX_LINES + 1))).toBe(false);
  });
});
