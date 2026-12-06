import type { IconName } from "@devdigest/ui";
import type { IntentConfidence } from "@devdigest/shared";

/** The only host a source link may point to (the server builds every URL as https://github.com/…). */
export const SOURCE_LINK_HOST = "github.com";

/** Confidence → badge colours (the label key comes from `confidenceKey`). */
export const CONFIDENCE_STYLE: Record<IntentConfidence, { color: string; bg: string }> = {
  explicit: { color: "var(--ok)", bg: "var(--ok-bg)" },
  inferred: { color: "var(--accent-text)", bg: "var(--accent-bg)" },
  weak: { color: "var(--warn)", bg: "var(--warn-bg)" },
};

/** Which scope column: in scope or out of scope. */
export type ScopeKind = "in" | "out";

/** Scope column → heading icon. */
export const SCOPE_ICON: Record<ScopeKind, IconName> = { in: "Check", out: "X" };
