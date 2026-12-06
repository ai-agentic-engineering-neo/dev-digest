import type { CSSProperties } from "react";

export const s = {
  body: { display: "flex", flexDirection: "column", gap: 14 } satisfies CSSProperties,
  status: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 } satisfies CSSProperties,
  degraded: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
    gap: 12,
  } satisfies CSSProperties,
  stat: {
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    columnGap: 10,
    alignItems: "center",
  } satisfies CSSProperties,
  statIcon: { gridRow: "1 / span 2", flexShrink: 0 } satisfies CSSProperties,
  statValue: { fontSize: 22, fontWeight: 700, color: "var(--text-primary)" } satisfies CSSProperties,
  statLabel: {
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  viewBar: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 } satisfies CSSProperties,
  viewSwitch: { display: "flex", gap: 6 } satisfies CSSProperties,
  summary: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  errorText: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
} as const;
