import { describe, it, expect } from "vitest";
import { countBlockers } from "./helpers";

describe("countBlockers", () => {
  it("counts only CRITICAL findings that are not dismissed", () => {
    expect(
      countBlockers([
        { severity: "CRITICAL", dismissed_at: null },
        { severity: "CRITICAL", dismissed_at: "2026-01-01T00:00:00Z" },
        { severity: "WARNING", dismissed_at: null },
        { severity: "CRITICAL", dismissed_at: null },
      ]),
    ).toBe(2);
  });
  it("is 0 for an empty list", () => {
    expect(countBlockers([])).toBe(0);
  });
});
