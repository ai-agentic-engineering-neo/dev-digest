import type { IconName } from "@devdigest/ui";
import type { IntentConfidence, IntentRiskKind } from "@devdigest/shared";

/** The only host a source link may point to (the server builds every URL as https://github.com/…). */
export const SOURCE_LINK_HOST = "github.com";

/** Confidence → message key under `intent.confidence` and badge colours. */
export const CONFIDENCE_STYLE: Record<IntentConfidence, { color: string; bg: string }> = {
  explicit: { color: "var(--ok)", bg: "var(--ok-bg)" },
  inferred: { color: "var(--accent-text)", bg: "var(--accent-bg)" },
  weak: { color: "var(--warn)", bg: "var(--warn-bg)" },
};

/** Risk-area kind → chip icon and its colour (the label is always text too). Message key: `intent.riskKind.<kind>`. */
export const RISK_KIND_STYLE: Record<IntentRiskKind, { icon: IconName; color: string }> = {
  security: { icon: "Shield", color: "var(--crit)" },
  dependency: { icon: "Boxes", color: "var(--warn)" },
  performance: { icon: "Zap", color: "var(--info)" },
  data: { icon: "Database", color: "var(--warn)" },
  api_contract: { icon: "Globe", color: "var(--accent-text)" },
  config: { icon: "Wrench", color: "var(--info)" },
  other: { icon: "AlertTriangle", color: "var(--text-muted)" },
};
