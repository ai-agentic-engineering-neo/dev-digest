import type { CSSProperties } from "react";

/** Styles for the agent editor's Evals tab. */
export const s = {
  wrap: { maxWidth: 1000, display: "flex", flexDirection: "column", gap: 24 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-muted)", margin: "4px 0 0" } satisfies CSSProperties,
  link: { color: "var(--accent-text)", fontSize: 13 } satisfies CSSProperties,
  linkRight: { color: "var(--accent-text)", fontSize: 13, marginLeft: "auto" } satisfies CSSProperties,
  actionsRight: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 4 } satisfies CSSProperties,
  cards: { display: "flex", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  name: {
    fontSize: 14,
    fontWeight: 600,
    maxWidth: 260,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  detail: { fontSize: 12, color: "var(--text-muted)", display: "flex", flexDirection: "column" } satisfies CSSProperties,
  actions: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 4 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, margin: 0 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
