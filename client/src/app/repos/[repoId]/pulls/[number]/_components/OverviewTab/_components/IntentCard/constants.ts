import type { IntentConfidence, IntentSourceKind } from "@devdigest/shared";

/** Badge colour per confidence level. */
export const CONFIDENCE_COLOR = {
  high: "var(--ok)",
  medium: "var(--warn)",
  low: "var(--text-muted)",
} as const satisfies Record<IntentConfidence, string>;

/** The level that shows the "weak hint" banner. */
export const LOW_CONFIDENCE: IntentConfidence = "low";

/** Source kinds whose `ref` (issue #, file path) is worth showing next to the kind. */
export const KINDS_WITH_REF: readonly IntentSourceKind[] = ["issue", "spec", "plan"];
