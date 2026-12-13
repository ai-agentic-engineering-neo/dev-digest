import { METRIC_COLOR } from "@/lib/eval-metrics";

/** Selectable ranges, in days. */
export const RANGE_OPTIONS = [7, 30, 90] as const;

/** Range used when `?days=` is missing or not one of `RANGE_OPTIONS`. */
export const DEFAULT_DAYS = 30;

/** Trend metrics in display order: label key under `eval.cards` / `eval.agentPage.metrics` / `eval.agentPage.legend`, line colour. */
export const TREND_METRICS = [
  { key: "recall", labelKey: "recall", color: METRIC_COLOR.recall },
  { key: "precision", labelKey: "precision", color: METRIC_COLOR.precision },
  { key: "grounding_pass_rate", labelKey: "grounding", color: METRIC_COLOR.grounding_pass_rate },
] as const;

export type TrendMetric = (typeof TREND_METRICS)[number]["key"];

/** Height of the trend chart. */
export const CHART_HEIGHT = 220;
