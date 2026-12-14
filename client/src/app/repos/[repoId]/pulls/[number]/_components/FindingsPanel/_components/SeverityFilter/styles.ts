import type { CSSProperties } from "react";

/** Co-located styles for SeverityFilter. */
export const styles = {
  group: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  // Outlined in the severity color; filled with it while active.
  getPillStyle: (color: string, active: boolean): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 12px",
    borderRadius: 999,
    border: `1px solid ${color}`,
    background: active ? color : "transparent",
    color: active ? "var(--bg-primary)" : color,
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    cursor: "pointer",
    transition: "background .12s, color .12s",
  }),
} as const;
