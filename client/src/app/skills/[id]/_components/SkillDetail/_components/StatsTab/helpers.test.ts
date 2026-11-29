import { describe, it, expect } from "vitest";
import { percentParts } from "./helpers";

describe("percentParts", () => {
  it("splits a rate into number and suffix, and keeps zero apart from unknown", () => {
    expect(percentParts(0.425)).toEqual({ value: "43", suffix: "%", score: 43 });
    expect(percentParts(0)).toEqual({ value: "0", suffix: "%", score: 0 });
    expect(percentParts(null)).toEqual({ value: "—" });
  });
});
