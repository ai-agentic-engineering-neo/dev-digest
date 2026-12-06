import { describe, it, expect } from "vitest";
import { canMove, moveItem } from "./list-order";

describe("moveItem", () => {
  it("moves to the ends", () => {
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  });

  it("clamps an out-of-range target and ignores a bad source", () => {
    expect(moveItem(["a", "b"], 0, 9)).toEqual(["b", "a"]);
    expect(moveItem(["a", "b"], 5, 0)).toEqual(["a", "b"]);
  });
});

describe("canMove", () => {
  it("accepts a move inside the list", () => {
    expect(canMove(3, 0, 2)).toBe(true);
  });

  it("refuses a no-op or a move past either end", () => {
    expect(canMove(3, 1, 1)).toBe(false);
    expect(canMove(3, 0, -1)).toBe(false);
    expect(canMove(3, 2, 3)).toBe(false);
  });
});
