/** Stats window (days) — matches the "(30D)" label. */
export const STATS_WINDOW_DAYS = 30;
/** Most-used skills card shows the top N. */
export const TOP_SKILLS = 5;

export const SEVERITY_ORDER = ["CRITICAL", "WARNING", "SUGGESTION"] as const;
export type SeverityKey = (typeof SEVERITY_ORDER)[number];

export const SEVERITY_COLOR: Record<SeverityKey, string> = {
  CRITICAL: "var(--crit)",
  WARNING: "var(--warn)",
  SUGGESTION: "var(--accent)",
};

/** Finding categories (FindingCategory) → chart colour; unknown → muted. */
export const CATEGORY_COLOR: Record<string, string> = {
  security: "var(--crit)",
  bug: "var(--warn)",
  perf: "#8b5cf6",
  style: "var(--accent)",
  test: "var(--ok)",
};
export const FALLBACK_COLOR = "var(--text-muted)";
