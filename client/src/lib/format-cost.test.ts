import { describe, it, expect } from "vitest";
import { formatCost, formatCostDelta, formatUsd2 } from "./format-cost";

describe("formatCost", () => {
  it("keeps 3 decimals at ≥ $0.01 and 2 significant digits below", () => {
    expect(formatCost(0.0142)).toBe("$0.014");
    expect(formatCost(0.012)).toBe("$0.012"); // not "$0.01"
    expect(formatCost(1.25)).toBe("$1.250");
    expect(formatCost(0.00134)).toBe("$0.0013");
    expect(formatCost(0.00999)).toBe("$0.010");
  });

  it("no data → '—', a real free run → '$0.000'", () => {
    expect(formatCost(null)).toBe("—");
    expect(formatCost(undefined)).toBe("—");
    expect(formatCost(0)).toBe("$0.000");
  });
});

describe("formatCostDelta", () => {
  it("signs the change", () => {
    expect(formatCostDelta(0.012)).toBe("+$0.012");
    expect(formatCostDelta(-0.0013)).toBe("−$0.0013");
  });
});

describe("formatUsd2", () => {
  it("prints two decimals", () => {
    expect(formatUsd2(0.06)).toBe("$0.06");
    expect(formatUsd2(0.2)).toBe("$0.20");
  });
});
