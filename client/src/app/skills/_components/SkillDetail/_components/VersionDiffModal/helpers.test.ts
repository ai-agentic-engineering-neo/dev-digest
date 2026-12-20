import { describe, it, expect } from "vitest";
import { fieldChanges } from "./helpers";

describe("fieldChanges", () => {
  it("lists only the changed scalar fields", () => {
    const old = { name: "a", description: "d", type: "rubric", body: "x" } as const;
    expect(fieldChanges(old, { ...old, type: "custom", body: "y" })).toEqual([
      { field: "type", from: "rubric", to: "custom" },
    ]);
  });
});
