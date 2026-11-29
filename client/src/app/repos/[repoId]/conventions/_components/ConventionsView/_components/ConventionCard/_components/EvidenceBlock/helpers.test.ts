import { describe, it, expect } from "vitest";
import { evidenceLabel } from "./helpers";

describe("evidenceLabel", () => {
  it("formats a line range", () => {
    expect(evidenceLabel("src/a.ts", 12, 18)).toBe("src/a.ts:12-18");
  });

  it("collapses a one-line range", () => {
    expect(evidenceLabel("src/a.ts", 7, 7)).toBe("src/a.ts:7");
    expect(evidenceLabel("src/a.ts", 7, null)).toBe("src/a.ts:7");
  });

  it("falls back to the bare path without a range", () => {
    expect(evidenceLabel("src/a.ts", null, null)).toBe("src/a.ts");
  });
});
