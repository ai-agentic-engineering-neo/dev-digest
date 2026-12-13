import type { EvalSkipReason } from "@devdigest/shared";
import type { QualityMetric } from "@/lib/eval-metrics";

/** Skip reason → message key under `eval.dashboard.skip`. */
export const SKIP_REASON_KEY: Record<EvalSkipReason, string> = {
  no_eval_cases: "noCases",
  eval_run_in_progress: "inProgress",
  not_configured: "notConfigured",
  too_many_eval_cases: "tooManyCases",
};

/** Message key for a reason this client does not know. */
export const SKIP_REASON_FALLBACK = "unknown";

/** Skeleton rows while the dashboard loads. */
export const SKELETON_ROWS = 3;

/** The three metrics of an agent card and a recent run, in order; `labelKey` resolves under `eval.dashboard.metrics`. */
export const DASHBOARD_METRICS: readonly { metric: QualityMetric; labelKey: string }[] = [
  { metric: "recall", labelKey: "recall" },
  { metric: "precision", labelKey: "precision" },
  { metric: "grounding_pass_rate", labelKey: "grounding" },
];
