import { describe, it, expect } from "vitest";
import { matchingLines, splitMatches } from "./helpers";

describe("prompt search helpers", () => {
  it("keeps only the matching lines, ignoring case", () => {
    expect(matchingLines("Alpha\nbeta\nALPHABET", "alpha")).toEqual([
      { number: 1, text: "Alpha" },
      { number: 3, text: "ALPHABET" },
    ]);
    expect(matchingLines("a\nb", "")).toEqual([
      { number: 1, text: "a" },
      { number: 2, text: "b" },
    ]);
  });

  it("splits a line around every match", () => {
    expect(splitMatches("xAbyab", "ab")).toEqual([
      { text: "x", match: false },
      { text: "Ab", match: true },
      { text: "y", match: false },
      { text: "ab", match: true },
    ]);
  });
});
