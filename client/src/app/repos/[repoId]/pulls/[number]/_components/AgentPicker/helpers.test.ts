import { describe, it, expect } from "vitest";
import { estimateSeconds, initialSelection, parseStored } from "./helpers";

describe("initialSelection", () => {
  it("checks every enabled agent when nothing was stored", () => {
    // First visit: no stored selection means all enabled agents are checked.
    expect(initialSelection(["a", "b", "c"], null)).toEqual(["a", "b", "c"]);
  });

  it("checks exactly the stored agents that are still enabled", () => {
    // "x" was stored but is no longer enabled; "b" is enabled but was not stored.
    expect(initialSelection(["a", "b", "c"], ["c", "x", "a"])).toEqual(["a", "c"]);
  });

  it("checks nothing when every stored agent was disabled", () => {
    // The stored selection wins over "check all": nothing is checked.
    expect(initialSelection(["a"], ["x"])).toEqual([]);
  });
});

describe("parseStored", () => {
  it("reads a string array and rejects anything else", () => {
    // Corrupt or foreign values behave like "nothing stored".
    expect(parseStored('["a","b"]')).toEqual(["a", "b"]);
    expect(parseStored(null)).toBeNull();
    expect(parseStored("not json")).toBeNull();
    expect(parseStored("[1,2]")).toBeNull();
    expect(parseStored('{"a":1}')).toBeNull();
  });
});

describe("estimateSeconds", () => {
  it("rounds to whole seconds, at least one, and null without an estimate", () => {
    // A 12.4 s median reads 12; a sub-second one never reads 0.
    expect(estimateSeconds(12_400)).toBe(12);
    expect(estimateSeconds(200)).toBe(1);
    expect(estimateSeconds(null)).toBeNull();
  });
});
