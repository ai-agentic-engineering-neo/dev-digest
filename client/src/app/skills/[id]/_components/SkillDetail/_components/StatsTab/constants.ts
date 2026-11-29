/** Donut colour per finding category; unknown categories take the fallback. */
export const CATEGORY_COLORS: Record<string, string> = {
  security: "var(--crit)",
  bug: "var(--warn)",
  perf: "#8b5cf6", // the design's violet; the design system has no variable for it
  style: "var(--accent)",
  test: "var(--ok)",
};
export const FALLBACK_CATEGORY_COLOR = "var(--text-muted)";
export const ACCEPT_RING = { size: 32, stroke: 3.5 } as const;
export const DONUT_SIZE = 120;
