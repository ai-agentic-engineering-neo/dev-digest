import type { CSSProperties } from "react";

/** Styles for the Eval Dashboard. */
export const s = {
  wrap: { padding: 28, display: "flex", flexDirection: "column", gap: 24, maxWidth: 1200 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  h1: { fontSize: 20, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, margin: "0 0 10px" } satisfies CSSProperties,
  spacer: { marginLeft: "auto" } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 14,
    padding: "12px 16px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    textDecoration: "none",
  } satisfies CSSProperties,
  name: { fontSize: 14, fontWeight: 600, minWidth: 160 } satisfies CSSProperties,
  last: { fontSize: 13, color: "var(--text-secondary)", flex: 1 } satisfies CSSProperties,
  metrics: { display: "flex", gap: 14, fontSize: 13 } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "8px 10px",
    fontSize: 12,
    color: "var(--text-muted)",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  td: { padding: "8px 10px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  skipped: { fontSize: 13, margin: 0, paddingLeft: 18 } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, margin: 0 } satisfies CSSProperties,
} as const;
