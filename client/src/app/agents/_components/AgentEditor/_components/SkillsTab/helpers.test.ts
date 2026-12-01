import { describe, it, expect } from "vitest";
import { moveTo, setLinked, stepBy } from "./helpers";

const IDS = ["a", "b", "c"];

describe("agent skill ordering", () => {
  it("attaches at the end once and detaches", () => {
    expect(setLinked(IDS, "d", true)).toEqual(["a", "b", "c", "d"]);
    expect(setLinked(IDS, "a", true)).toBe(IDS);
    expect(setLinked(IDS, "b", false)).toEqual(["a", "c"]);
  });

  it("moves in both directions", () => {
    expect(moveTo(IDS, "a", "c")).toEqual(["b", "c", "a"]);
    expect(moveTo(IDS, "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveTo(IDS, "a", "zz")).toBe(IDS);
  });

  it("steps over hidden neighbours and stops at the ends", () => {
    const visible = (id: string) => id !== "b";
    expect(stepBy(IDS, "c", -1, visible)).toEqual(["c", "a", "b"]);
    expect(stepBy(IDS, "a", -1, visible)).toBe(IDS);
    expect(stepBy(IDS, "c", 1, visible)).toBe(IDS);
  });
});
