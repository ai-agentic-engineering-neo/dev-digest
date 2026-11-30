/** Constants for the INTENT card (M3). Types come from shared via `import type` only. */
import type { IconName } from "@devdigest/ui";
import type { IntentConfidence, IntentRiskKind, IntentSourceStatus } from "@devdigest/shared";

/** Icon shown on a risk-area chip, by risk kind. */
export const RISK_ICON: Record<IntentRiskKind, IconName> = {
  auth: "Lock",
  security: "Shield",
  dependency: "Boxes",
  performance: "Zap",
  data: "Database",
  api: "Globe",
  config: "Settings",
  infra: "Cpu",
  other: "AlertTriangle",
};

/** Badge colours of the confidence level (runtime values for the `Badge` primitive). */
export const CONFIDENCE_TONE: Record<IntentConfidence, { color: string; bg: string }> = {
  high: { color: "var(--ok)", bg: "var(--ok-bg)" },
  medium: { color: "var(--warn)", bg: "var(--warn-bg)" },
  low: { color: "var(--text-muted)", bg: "var(--bg-hover)" },
};

/** Display order of intent sources by status: used first, skipped last. */
export const SOURCE_STATUS_ORDER: IntentSourceStatus[] = ["used", "referenced", "unreachable", "skipped"];
