import type { EvalCompareMetric } from "@/lib/eval-metrics";

/** Width of the compare modal. */
export const COMPARE_WIDTH = 900;

/** Rows of the compare modal, in display order; `labelKey` resolves under `eval.compare.metrics`. */
export const COMPARE_METRICS: readonly { metric: EvalCompareMetric; labelKey: string }[] = [
  { metric: "recall", labelKey: "recall" },
  { metric: "precision", labelKey: "precision" },
  { metric: "grounding_pass_rate", labelKey: "grounding" },
  { metric: "invalid_citations", labelKey: "invalidCitations" },
  { metric: "cost_usd", labelKey: "cost" },
];

/** Runs compared at once. */
export const COMPARE_COUNT = 2;

/** Columns of the runs table, in display order; each key resolves under `eval.runsTable.columns`. */
export const RUNS_TABLE_COLUMNS = [
  "started",
  "status",
  "model",
  "version",
  "dataset",
  "recall",
  "precision",
  "grounding",
  "invalidCitations",
  "pass",
  "cost",
] as const;
