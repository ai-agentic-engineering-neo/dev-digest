import { METRIC_COLOR, type EvalCompareMetric } from "@/lib/eval-metrics";

/** Width of the compare modal. */
export const COMPARE_WIDTH = 1040;

/** Rows of the compare modal, in display order; `labelKey` resolves under `eval.compare.metrics`. */
export const COMPARE_METRICS: readonly { metric: EvalCompareMetric; labelKey: string }[] = [
  { metric: "recall", labelKey: "recall" },
  { metric: "precision", labelKey: "precision" },
  { metric: "grounding_pass_rate", labelKey: "grounding" },
  { metric: "invalid_citations", labelKey: "invalidCitations" },
  { metric: "cost_usd", labelKey: "cost" },
];

/** The four tiles of the compare modal: metric, label key under `eval.compare.metrics`, value colour. */
export const COMPARE_TILES: readonly { metric: EvalCompareMetric; labelKey: string; color: string }[] = [
  { metric: "recall", labelKey: "recall", color: METRIC_COLOR.recall },
  { metric: "precision", labelKey: "precision", color: METRIC_COLOR.precision },
  { metric: "grounding_pass_rate", labelKey: "grounding", color: METRIC_COLOR.grounding_pass_rate },
  { metric: "cost_usd", labelKey: "cost", color: "var(--text-primary)" },
];

/** Runs compared at once. */
export const COMPARE_COUNT = 2;

/** Columns of the runs table, in display order; each key resolves under `eval.runsTable.columns`. */
export const RUNS_TABLE_COLUMNS = [
  "started",
  "version",
  "model",
  "dataset",
  "recall",
  "precision",
  "grounding",
  "invalidCitations",
  "pass",
  "cost",
] as const;
