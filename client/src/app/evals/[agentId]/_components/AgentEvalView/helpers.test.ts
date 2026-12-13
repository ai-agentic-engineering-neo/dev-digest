import { describe, it, expect } from "vitest";
import { hasNoCases, metricForCard, parseDays, sparkValues, trendSeries, trendSummary } from "./helpers";

const point = (recall: number | null, precision: number | null, grounding: number | null) => ({
  run_id: "r",
  started_at: "2026-12-01T00:00:00Z",
  recall,
  precision,
  grounding_pass_rate: grounding,
});

describe("parseDays", () => {
  it("accepts the three ranges and defaults the rest to 30", () => {
    expect(parseDays("7")).toBe(7);
    expect(parseDays("90")).toBe(90);
    expect(parseDays("5")).toBe(30);
    expect(parseDays(null)).toBe(30);
    expect(parseDays("abc")).toBe(30);
  });
});

describe("trendSeries / sparkValues", () => {
  const trend = [point(0.5, 0.6, null), point(0.7, null, 0.9)];

  it("carries the previous value over a run without one", () => {
    expect(trendSeries(trend)).toEqual({
      recall: [0.5, 0.7],
      precision: [0.6, 0.6],
      grounding_pass_rate: [0, 0.9],
    });
  });

  it("keeps only real values for a sparkline", () => {
    expect(sparkValues(trend, "precision")).toEqual([0.6]);
  });
});

describe("trendSummary", () => {
  it("gives the first and last value of each metric", () => {
    const rows = trendSummary([point(0.5, 0.6, null), point(0.75, 0.6, null)]);
    expect(rows[0]).toEqual({ labelKey: "recall", first: "50%", last: "75%" });
    expect(rows[2]).toEqual({ labelKey: "grounding", first: "—", last: "—" });
  });
});

describe("metricForCard / hasNoCases", () => {
  it("joins a card to its trend metric by key", () => {
    expect(metricForCard("precision")?.labelKey).toBe("precision");
    expect(metricForCard("invalid_citations")).toBeUndefined();
  });

  it("has no cases only without active cases and runs", () => {
    expect(hasNoCases({ active_case_count: 0, runs: [] })).toBe(true);
    expect(hasNoCases({ active_case_count: 1, runs: [] })).toBe(false);
  });
});
