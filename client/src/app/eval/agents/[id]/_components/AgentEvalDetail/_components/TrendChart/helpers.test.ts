import { describe, it, expect } from "vitest";
import type { EvalTrendPoint } from "@devdigest/shared";
import { trendRows, datasetChangeIndexes } from "./helpers";

const pt = (ran_at: string, dataset_version: number, recall: number | null = 0.5): EvalTrendPoint => ({
  run_id: ran_at,
  ran_at,
  recall,
  precision: 0.5,
  grounding_pass_rate: null,
  cases_passed: 1,
  cases_scored: 2,
  model: "m",
  agent_version: 1,
  dataset_version,
  skills: [],
  cost_usd: null,
  trials: 1,
});

describe("trend chart helpers", () => {
  it("orders rows oldest first and keeps missing values null", () => {
    const rows = trendRows([pt("2026-12-02", 1), pt("2026-12-01", 1, null)]);
    // oldest first
    expect(rows.map((r) => r.point.ran_at)).toEqual(["2026-12-01", "2026-12-02"]);
    // null stays null so the chart draws a gap
    expect(rows[0]!.recall).toBeNull();
  });

  it("marks where the dataset version changes", () => {
    const rows = trendRows([pt("2026-12-01", 1), pt("2026-12-02", 1), pt("2026-12-03", 2)]);
    // change happens at the third row
    expect(datasetChangeIndexes(rows)).toEqual([2]);
  });
});
