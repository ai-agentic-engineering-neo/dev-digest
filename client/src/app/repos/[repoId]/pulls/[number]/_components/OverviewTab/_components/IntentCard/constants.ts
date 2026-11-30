import type { IconName } from "@devdigest/ui";

/** Local mirror of IntentRiskKind (enums are not value-imported from @devdigest/shared). */
export const RISK_KINDS = [
  "security",
  "auth",
  "data",
  "dependency",
  "performance",
  "api",
  "config",
  "other",
] as const;
export type RiskKind = (typeof RISK_KINDS)[number];

export const RISK_ICON: Record<RiskKind, IconName> = {
  security: "Shield",
  auth: "Lock",
  data: "Database",
  dependency: "Boxes",
  performance: "Zap",
  api: "Workflow",
  config: "Settings",
  other: "AlertTriangle",
};

export const EVIDENCE_COLOR = {
  high: "var(--ok)",
  medium: "var(--warn)",
  low: "var(--text-muted)",
} as const;

export const SHORT_SHA_LENGTH = 7;
