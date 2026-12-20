import { describe, it, expect } from "vitest";
import { SEV_COLOR, severityRank } from "./severity";

describe("severity", () => {
  it("ranks the most severe first and unknown last", () => {
    expect(["SUGGESTION", "X", "CRITICAL", "WARNING"].sort((a, b) => severityRank(a) - severityRank(b))).toEqual([
      "CRITICAL",
      "WARNING",
      "SUGGESTION",
      "X",
    ]);
    expect(SEV_COLOR.CRITICAL).toBe("var(--crit)");
  });
});
