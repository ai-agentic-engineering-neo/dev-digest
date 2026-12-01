import { describe, expect, it } from "vitest";
import { lineLabel } from "./finding-location";

describe("lineLabel", () => {
  it("returns a single number for a one-line finding", () => {
    expect(lineLabel({ start_line: 11, end_line: 11 })).toBe("11");
  });
  it("returns a range for a multi-line finding", () => {
    expect(lineLabel({ start_line: 11, end_line: 15 })).toBe("11-15");
  });
});
