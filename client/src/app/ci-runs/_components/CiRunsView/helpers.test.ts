import { describe, it, expect } from "vitest";
import { asStatus, formatCost, formatDuration, safeJobUrl } from "./helpers";

describe("CiRunsView helpers", () => {
  it("shows an em dash when cost or duration is unknown", () => {
    // null and undefined are unknown
    expect(formatCost(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    // zero is a real value, not unknown
    expect(formatCost(0)).toBe("$0.0000");
    expect(formatDuration(0)).toBe("0s");
  });

  it("formats durations in seconds and minutes", () => {
    // under a minute
    expect(formatDuration(42)).toBe("42s");
    // minutes and seconds
    expect(formatDuration(125)).toBe("2m 5s");
  });

  it("only links GitHub URLs", () => {
    // a GitHub Actions URL passes
    expect(safeJobUrl("https://github.com/a/b/actions/runs/1")).toBe("https://github.com/a/b/actions/runs/1");
    // other schemes and hosts are dropped
    expect(safeJobUrl("javascript:alert(1)")).toBeNull();
    expect(safeJobUrl("https://evil.example/x")).toBeNull();
    expect(safeJobUrl(null)).toBeNull();
  });

  it("narrows only known statuses", () => {
    // known
    expect(asStatus("failed")).toBe("failed");
    // unknown or null
    expect(asStatus("weird")).toBeNull();
    expect(asStatus(null)).toBeNull();
  });
});
