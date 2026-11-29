/** Category slice colours, in rank order (categories are free text, so by position). */
export const CATEGORY_COLORS: readonly string[] = [
  "var(--accent)",
  "var(--warn)",
  "var(--ok)",
  "var(--crit)",
  "var(--info)",
];

/** Colour of the summed "other" slice. */
export const OTHER_COLOR = "var(--stale)";

/** The server's name for the summed remainder (top 5 + other). */
export const OTHER_CATEGORY = "other";
