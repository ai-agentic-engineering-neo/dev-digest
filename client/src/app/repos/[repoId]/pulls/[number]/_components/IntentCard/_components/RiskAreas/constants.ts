import type { IconName } from "@devdigest/ui";
import type { IntentRiskKind } from "@devdigest/shared";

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
