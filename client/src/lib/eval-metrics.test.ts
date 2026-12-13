import { describe, it, expect } from "vitest";
import {
  summaryCards,
  deltaVerdict,
  formatDeltaPoints,
  formatPass,
  formatRate,
  formatRunTime,
  scopeTagKey,
  hasTrend,
  isRunActive,
  sparklineTrend,
} from "./eval-metrics";

describe("isRunActive", () => {
  it("is true only for a running run", () => {
    expect(isRunActive({ status: "running" })).toBe(true);
    expect(isRunActive({ status: "done" })).toBe(false);
    expect(isRunActive(undefined)).toBe(false);
  });
});

describe("hasTrend / sparklineTrend", () => {
  it("needs two points", () => {
    expect(hasTrend([0.5])).toBe(false);
    expect(hasTrend([0.5, 0.6])).toBe(true);
    expect(sparklineTrend([0.5])).toBeUndefined();
    expect(sparklineTrend(undefined)).toBeUndefined();
    expect(sparklineTrend([0.5, 0.6])).toEqual([0.5, 0.6]);
  });
});

describe("formatRate / formatPass", () => {
  it("shows a dash for a null metric", () => {
    expect(formatRate(null)).toBe("—");
    expect(formatPass(0, 0)).toBe("—");
  });

  it("formats values", () => {
    expect(formatRate(0.87)).toBe("87%");
    expect(formatPass(17, 20)).toBe("17/20");
  });
});

describe("formatDeltaPoints", () => {
  it("has no delta for null", () => {
    expect(formatDeltaPoints(null)).toBeNull();
  });

  it("turns a fraction into points with a direction", () => {
    expect(formatDeltaPoints(0.04)).toEqual({ text: "↑ 4pt", direction: "up" });
    expect(formatDeltaPoints(-0.125)).toEqual({ text: "↓ 12.5pt", direction: "down" });
    expect(formatDeltaPoints(0)).toEqual({ text: "0pt", direction: "flat" });
  });
});

describe("deltaVerdict", () => {
  it.each([
    ["recall", 0.5, 0.7, "better"],
    ["precision", 0.7, 0.5, "worse"],
    ["invalid_citations", 1, 3, "worse"],
    ["invalid_citations", 3, 1, "better"],
    ["cost_usd", 0.01, 0.02, "worse"],
    ["grounding_pass_rate", 0.9, 0.9, "same"],
  ] as const)("%s %s → %s is %s", (metric, a, b, expected) => {
    expect(deltaVerdict(metric, a, b)).toBe(expected);
  });

  it("is null when a side is unknown", () => {
    expect(deltaVerdict("recall", null, 0.5)).toBeNull();
  });
});

describe("summaryCards", () => {
  const latest = {
    metrics: { recall: 0.8, precision: 0.5, grounding_pass_rate: null, invalid_citations: 2, unlabeled_count: 0, cases_passed: 17, cases_scored: 20, cases_errored: 0 },
  };
  const deltas = { recall: 0.04, precision: -0.1, grounding_pass_rate: null, invalid_citations: 1, cases_passed: 2 };

  it("shows values with the change and whether it is good", () => {
    const cards = summaryCards({ latest, deltas } as never);
    expect(cards.map((c) => [c.key, c.value, c.delta])).toEqual([
      ["recall", "80%", { text: "↑ 4pt", tone: "good" }],
      ["precision", "50%", { text: "↓ 10pt", tone: "bad" }],
      ["grounding_pass_rate", "—", null],
      ["invalid_citations", "2", { text: "+1", tone: "bad" }],
      ["cases_passed", "17/20", { text: "+2", tone: "good" }],
    ]);
  });

  it("is all dashes with no delta before any suite run", () => {
    const cards = summaryCards({ latest: null, deltas: null });
    expect(cards.every((c) => c.value === "—" && c.delta === null)).toBe(true);
  });
});

describe("formatRunTime / scopeTagKey", () => {
  it("formats a start as UTC date and minutes", () => {
    expect(formatRunTime("2026-12-01T10:05:33Z")).toBe("2026-12-01 10:05");
  });
  it("tags only runs that are not a suite run", () => {
    expect(scopeTagKey("suite")).toBeNull();
    expect(scopeTagKey("case")).toBe("case");
    expect(scopeTagKey("sensitivity")).toBe("sensitivity");
  });
});
