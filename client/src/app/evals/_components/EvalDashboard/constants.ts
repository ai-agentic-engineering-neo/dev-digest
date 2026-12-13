import type { EvalSkipReason } from "@devdigest/shared";

/** Skip reason → message key under `eval.dashboard.skip`. */
export const SKIP_REASON_KEY: Record<EvalSkipReason, string> = {
  no_eval_cases: "noCases",
  eval_run_in_progress: "inProgress",
  not_configured: "notConfigured",
  too_many_eval_cases: "tooManyCases",
};

/** Message key for a reason this client does not know. */
export const SKIP_REASON_FALLBACK = "unknown";

/** Columns of the recent runs table; `key` resolves under `eval.dashboard.columns`. */
export const RECENT_COLUMNS = ["agent", "date", "version", "status", "recall", "precision", "grounding", "pass"] as const;

/** Skeleton rows while the dashboard loads. */
export const SKELETON_ROWS = 3;
