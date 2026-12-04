import type { CSSProperties } from "react";

export const s = {
  chart: { display: "flex", alignItems: "flex-end", gap: 12, height: 150 } satisfies CSSProperties,
  col: {
    flex: 1,
    height: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    gap: 6,
  } satisfies CSSProperties,
  stack: {
    flex: 1,
    display: "flex",
    flexDirection: "column-reverse",
    gap: 2,
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  segment: (color: string, pct: number): CSSProperties => ({
    height: `${pct}%`,
    background: color,
    borderRadius: 2,
    minHeight: 3,
  }),
  xLabel: { fontSize: 11, color: "var(--text-muted)", textAlign: "center" } satisfies CSSProperties,
  legend: { display: "flex", gap: 16, marginTop: 14, fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  legendItem: { display: "inline-flex", alignItems: "center", gap: 6 } satisfies CSSProperties,
  swatch: (color: string): CSSProperties => ({ width: 10, height: 10, borderRadius: 2, background: color }),
} as const;
