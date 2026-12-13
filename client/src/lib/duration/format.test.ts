import { describe, it, expect } from "vitest";
import { formatRunDuration, NO_DURATION } from "./index";

describe("formatRunDuration", () => {
  it("shows a placeholder for a run without a duration", () => {
    expect(formatRunDuration(null)).toBe(NO_DURATION);
  });

  it("formats a duration", () => {
    expect(formatRunDuration(8)).toBe("8s");
  });
});
