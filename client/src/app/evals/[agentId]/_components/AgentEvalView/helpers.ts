import type { EvalTrendPoint } from "@devdigest/shared";
import { formatRate } from "@/lib/eval-metrics";
import { DEFAULT_DAYS, RANGE_OPTIONS, TREND_METRICS, type TrendMetric } from "./constants";

/** The `?days=` value as a selectable range; anything else is the default. */
export function parseDays(raw: string | null | undefined): number {
  const n = Number(raw);
  return (RANGE_OPTIONS as readonly number[]).includes(n) ? n : DEFAULT_DAYS;
}

/** One series per metric, in run order. A run with no value for a metric repeats the previous one (0 before any). */
export function trendSeries(trend: readonly EvalTrendPoint[]): Record<TrendMetric, number[]> {
  const out = { recall: [], precision: [], grounding_pass_rate: [] } as Record<TrendMetric, number[]>;
  for (const { key } of TREND_METRICS) {
    let last = 0;
    for (const p of trend) {
      last = p[key] ?? last;
      out[key].push(last);
    }
  }
  return out;
}

/** Sparkline values of a metric: only the runs that have a value. */
export function sparkValues(trend: readonly EvalTrendPoint[], key: TrendMetric): number[] {
  return trend.flatMap((p) => (p[key] == null ? [] : [p[key]]));
}

/** First and last value of each metric as text, for a screen reader (the chart itself is not readable). */
export function trendSummary(
  trend: readonly EvalTrendPoint[],
): { labelKey: string; first: string; last: string }[] {
  return TREND_METRICS.map(({ key, labelKey }) => {
    const values = sparkValues(trend, key);
    return { labelKey, first: formatRate(values[0]), last: formatRate(values[values.length - 1]) };
  });
}
