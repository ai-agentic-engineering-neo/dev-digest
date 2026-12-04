import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 18, maxWidth: 1000 } satisfies CSSProperties,
  loading: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  kpis: { display: "flex", gap: 14 } satisfies CSSProperties,
  delta: (better: boolean): CSSProperties => ({
    fontSize: 13,
    fontWeight: 600,
    color: better ? "var(--ok)" : "var(--crit)",
  }),
  card: {
    background: "var(--bg-elevated)",
    border: "1px solid var(--border)",
    borderRadius: 9,
    padding: "18px 20px",
    minWidth: 0,
  } satisfies CSSProperties,
  cardTitle: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    marginBottom: 14,
  } satisfies CSSProperties,
  sectionTitle: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    margin: "4px 0 12px",
  } satisfies CSSProperties,
  twoCol: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  footnote: { fontSize: 12, color: "var(--text-muted)", marginTop: 10 } satisfies CSSProperties,
} as const;
