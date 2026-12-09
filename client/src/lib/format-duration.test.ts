import { describe, it, expect } from "vitest";
import { formatDuration } from "./format-duration";

describe("formatDuration", () => {
  it.each([
    [850, "850ms"],
    [6_200, "6.2s"],
    [59_940, "59.9s"],
    [125_000, "2m 05s"],
    [3_725_000, "1h 02m"],
  ])("%d ms → %s", (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });

  it("renders a dash for missing or invalid input", () => {
    expect([null, undefined, -1, Number.NaN].map(formatDuration)).toEqual(["—", "—", "—", "—"]);
  });

  it("keeps the trace-drawer scale stable", () => {
    expect([0, 999, 1_000, 61_000, 7_200_000].map(formatDuration)).toMatchSnapshot();
  });
});
