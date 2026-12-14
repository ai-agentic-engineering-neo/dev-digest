import { describe, it, expect } from "vitest";
import type { EvalRunSummary } from "@devdigest/shared";
import {
  formatPct,
  deltaPoints,
  isFinished,
  latestFinished,
  regressionDrops,
  metricSeries,
  formatRunTime,
  formatCost,
} from "./eval-metrics";

const run = (over: Partial<EvalRunSummary> & { recall?: number | null; precision?: number | null }): EvalRunSummary => {
  const { recall = 0.8, precision = 0.9, ...rest } = over;
  return {
    id: "r",
    agent_id: "a",
    agent_name: "Sec",
    status: "succeeded",
    reason: null,
    started_at: "2026-12-01T10:00:00.000Z",
    finished_at: "2026-12-01T10:01:00.000Z",
    duration_ms: 60000,
    agent_version: 1,
    provider: "openai",
    model: "gpt-4.1",
    strategy: "single-pass",
    skills: [],
    dataset_version: 1,
    case_count: 5,
    trials: 1,
    progress: { completed: 5, total: 5 },
    metrics: {
      recall,
      precision,
      grounding_pass_rate: 1,
      cases_passed: 4,
      cases_scored: 5,
      invalid_citations: 0,
      unlabelled_findings: 0,
    },
    cost_usd: 0.1,
    cost_partial: false,
    ...rest,
  };
};

describe("eval-metrics", () => {
  it("formats a missing value as a dash and a fraction as a rounded percent", () => {
    // null means "no data in this run", never 0%
    expect(formatPct(null)).toBe("—");
    // 0 is a real value and must not be confused with no data
    expect(formatPct(0)).toBe("0%");
    // fractions round to whole percent
    expect(formatPct(0.824)).toBe("82%");
  });

  it("computes the delta in points and returns null when a side has no data", () => {
    // 0.78 → 0.82 is +4 points
    expect(deltaPoints(0.78, 0.82)).toBe(4);
    // a drop is negative
    expect(deltaPoints(0.93, 0.91)).toBe(-2);
    // no baseline → no delta
    expect(deltaPoints(null, 0.5)).toBeNull();
  });

  it("treats only succeeded and partial runs as finished and picks the newest", () => {
    const runs = [
      run({ id: "old", started_at: "2026-12-01T10:00:00.000Z" }),
      run({ id: "cancelled", status: "cancelled", started_at: "2026-12-03T10:00:00.000Z" }),
      run({ id: "partial", status: "partial", started_at: "2026-12-02T10:00:00.000Z" }),
    ];
    // running / failed / cancelled are not finished
    expect(isFinished(runs[1]!)).toBe(false);
    // the cancelled run is newest but excluded, so the partial one wins
    expect(latestFinished(runs)?.id).toBe("partial");
    // nothing finished → null
    expect(latestFinished([runs[1]!])).toBeNull();
  });

  it("reports drops of at least one point, and nothing across dataset versions", () => {
    const prev = run({ recall: 0.8, precision: 0.93 });
    const next = run({ recall: 0.82, precision: 0.91 });
    // precision lost 2 points; recall went up so it is not listed
    expect(regressionDrops(next, prev)).toEqual([{ metric: "precision", points: 2 }]);
    // a different dataset makes the numbers incomparable
    expect(regressionDrops({ ...next, dataset_version: 2 }, prev)).toEqual([]);
    // a sub-point wobble is noise
    expect(regressionDrops(run({ precision: 0.925 }), run({ precision: 0.93 }))).toEqual([]);
  });

  it("builds a sparkline series oldest to newest and skips runs without a value", () => {
    const runs = [
      run({ id: "n", recall: 0.9, started_at: "2026-12-03T00:00:00.000Z" }),
      run({ id: "m", recall: null, started_at: "2026-12-02T00:00:00.000Z" }),
      run({ id: "o", recall: 0.7, started_at: "2026-12-01T00:00:00.000Z" }),
    ];
    // oldest first, the null run is skipped
    expect(metricSeries(runs, "recall")).toEqual([0.7, 0.9]);
  });

  it("formats a run time in UTC and falls back to the raw text when it is not a date", () => {
    // fixed zone, minute precision
    expect(formatRunTime("2026-05-29T09:14:33.000Z")).toBe("2026-05-29 09:14");
    // garbage is shown as is rather than "Invalid Date"
    expect(formatRunTime("soon")).toBe("soon");
  });

  it("formats cost, marking partial totals and unknown values", () => {
    // two decimals
    expect(formatCost(0.234)).toBe("$0.23");
    // partial total is a lower bound
    expect(formatCost(0.234, true)).toBe("≥$0.23");
    // unknown
    expect(formatCost(null)).toBe("—");
  });
});
