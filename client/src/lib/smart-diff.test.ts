import { describe, it, expect } from "vitest";
import type { SmartDiff } from "@devdigest/shared";
import { SMART_DIFF_MAX_ANSWERS, SMART_DIFF_RETRY_MS, coversAllFiles, smartDiffRetryDelay } from "./smart-diff";

const diff = (paths: string[]): SmartDiff => ({
  groups: [{ role: "core", files: paths.map((path) => ({ path, additions: 1, deletions: 0, finding_lines: [] })) }],
  split_suggestion: { too_big: false, total_lines: paths.length, proposed_splits: [] },
});

describe("coversAllFiles", () => {
  it("is true when every PR file is classified, false when one is missing", () => {
    expect(coversAllFiles(diff(["a.ts", "b.ts"]), ["a.ts", "b.ts"])).toBe(true);
    expect(coversAllFiles(diff([]), ["a.ts"])).toBe(false);
  });
});

describe("smartDiffRetryDelay", () => {
  it("asks again while files are missing, and stops when complete, without data or out of retries", () => {
    expect(smartDiffRetryDelay(diff([]), ["a.ts"], 1)).toBe(SMART_DIFF_RETRY_MS);
    expect(smartDiffRetryDelay(diff(["a.ts"]), ["a.ts"], 1)).toBe(false);
    expect(smartDiffRetryDelay(undefined, ["a.ts"], 0)).toBe(false);
    expect(smartDiffRetryDelay(diff([]), ["a.ts"], SMART_DIFF_MAX_ANSWERS)).toBe(false);
  });
});
