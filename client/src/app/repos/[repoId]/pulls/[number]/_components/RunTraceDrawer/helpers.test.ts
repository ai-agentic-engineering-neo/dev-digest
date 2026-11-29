import { describe, it, expect } from "vitest";
import { skillsMeta } from "./helpers";

describe("skillsMeta", () => {
  it("summarises names and tokens", () => {
    expect(skillsMeta(["a", "b", "c"], 4210)).toEqual({ count: 3, tokens: "4,210", names: "a, b, c" });
  });
  it("is null without skills; tokens null when unknown", () => {
    expect(skillsMeta(null, 10)).toBeNull();
    expect(skillsMeta([], 10)).toBeNull();
    expect(skillsMeta(["a"], null)).toEqual({ count: 1, tokens: null, names: "a" });
  });
});
