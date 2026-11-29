import { describe, it, expect } from "vitest";
import { CONVENTION_RULE_MAX } from "./constants";
import { confidenceColor, confidencePct, nextStatus, ruleError } from "./helpers";

describe("nextStatus", () => {
  it("moves a pending card to the clicked decision", () => {
    expect(nextStatus("pending", "accepted")).toBe("accepted");
    expect(nextStatus("pending", "rejected")).toBe("rejected");
  });

  it("switches between decisions", () => {
    expect(nextStatus("accepted", "rejected")).toBe("rejected");
    expect(nextStatus("rejected", "accepted")).toBe("accepted");
  });

  it("returns to pending when the active decision is clicked again", () => {
    expect(nextStatus("accepted", "accepted")).toBe("pending");
    expect(nextStatus("rejected", "rejected")).toBe("pending");
  });
});

describe("ruleError", () => {
  it("accepts a rule within the limit, measured after trim", () => {
    expect(ruleError("Use named exports.")).toBeNull();
    expect(ruleError(`  ${"x".repeat(CONVENTION_RULE_MAX)}  `)).toBeNull();
  });

  it("flags a blank rule", () => {
    expect(ruleError("   \n ")).toEqual({ kind: "required" });
  });

  it("flags a rule over the contract max", () => {
    expect(ruleError("x".repeat(CONVENTION_RULE_MAX + 1))).toEqual({
      kind: "tooLong",
      count: CONVENTION_RULE_MAX + 1,
      max: CONVENTION_RULE_MAX,
    });
  });
});

describe("confidence", () => {
  it("rounds and clamps to a percent", () => {
    expect(confidencePct(0.874)).toBe(87);
    expect(confidencePct(1.2)).toBe(100);
    expect(confidencePct(-0.1)).toBe(0);
  });

  it("picks a colour by level", () => {
    expect(confidenceColor(0.9)).toBe("var(--ok)");
    expect(confidenceColor(0.7)).toBe("var(--warn)");
    expect(confidenceColor(0.4)).toBe("var(--text-muted)");
  });
});
