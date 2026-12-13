import type { CSSProperties } from "react";
import type { RunCostBadgeVariant } from "./RunCostBadge";

/** Co-located styles for RunCostBadge (extracted from inline styles). */
export const s = {
  badge: (variant: RunCostBadgeVariant): CSSProperties => ({
    fontSize: variant === "compact" ? 13 : 11,
    color: "var(--text-muted)",
    whiteSpace: "nowrap",
  }),
} as const;
