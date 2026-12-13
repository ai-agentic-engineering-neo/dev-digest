import { describe, it, expect } from "vitest";
import { mergedDate, priorHref } from "./helpers";

describe("prior PR helpers", () => {
  it("builds the PR link only when the repo name is known", () => {
    expect(priorHref("acme/api", 12)).toBe("https://github.com/acme/api/pull/12");
    expect(priorHref(null, 12)).toBeNull();
  });

  it("returns the merge day, or null when unmerged", () => {
    expect(mergedDate("2026-03-04T10:00:00Z")).toBe("2026-03-04");
    expect(mergedDate(null)).toBeNull();
  });
});
