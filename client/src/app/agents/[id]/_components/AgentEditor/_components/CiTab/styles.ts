import type { CSSProperties } from "react";

/** Styles for the agent editor's CI tab. */
export const s = {
  wrap: { maxWidth: 1000, display: "flex", flexDirection: "column", gap: 24 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  h3: { fontSize: 14, fontWeight: 700, margin: "0 0 10px" } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-muted)", margin: "4px 0 0" } satisfies CSSProperties,
  actions: { marginLeft: "auto", display: "flex", gap: 8 } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  empty: {
    padding: 20,
    borderRadius: 8,
    border: "1px dashed var(--border-strong)",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  } satisfies CSSProperties,
  emptyTitle: { fontWeight: 700, fontSize: 14 } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
  results: { margin: 0, padding: 0, listStyle: "none", fontSize: 13, display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, margin: 0 } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-secondary)", margin: "6px 0 0" } satisfies CSSProperties,
};
