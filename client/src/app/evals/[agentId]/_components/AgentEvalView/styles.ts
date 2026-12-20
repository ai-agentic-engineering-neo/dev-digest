import type { CSSProperties } from "react";

/** Styles for the per-agent eval page. */
export const s = {
  wrap: { padding: 28, display: "flex", flexDirection: "column", gap: 24, maxWidth: 1200 } satisfies CSSProperties,
  back: { color: "var(--accent-text)", fontSize: 13 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  h1: { fontSize: 20, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-muted)", margin: "4px 0 0" } satisfies CSSProperties,
  controls: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  selectWrap: { width: 200 } satisfies CSSProperties,
  rangeWrap: { width: 150 } satisfies CSSProperties,
  alert: {
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--crit)",
    background: "var(--bg-elevated)",
    color: "var(--crit)",
    fontSize: 14,
    fontWeight: 600,
  } satisfies CSSProperties,
  cards: { display: "flex", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  chartBox: {
    padding: 16,
    borderRadius: 9,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  legend: { display: "flex", gap: 14, fontSize: 12, marginBottom: 6 } satisfies CSSProperties,
  legendItem: (color: string): CSSProperties => ({ color, fontWeight: 600 }),
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, margin: "0 0 10px" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, margin: 0 } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
} as const;
