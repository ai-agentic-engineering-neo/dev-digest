/** Selectable ranges, in days. */
export const RANGE_OPTIONS = [7, 30, 90] as const;

/** Range used when `?days=` is missing or not one of `RANGE_OPTIONS`. */
export const DEFAULT_DAYS = 30;

/** Fewer suite runs than this in the range: no chart, a hint instead. */
export const MIN_TREND_POINTS = 2;

/** Trend metrics in display order: label key under `eval.agentPage.metrics`, line colour. */
export const TREND_METRICS = [
  { key: "recall", labelKey: "recall", color: "var(--accent)" },
  { key: "precision", labelKey: "precision", color: "var(--ok)" },
  { key: "grounding_pass_rate", labelKey: "grounding", color: "var(--warn)" },
] as const;

export type TrendMetric = (typeof TREND_METRICS)[number]["key"];

/** Height of the trend chart. */
export const CHART_HEIGHT = 220;
