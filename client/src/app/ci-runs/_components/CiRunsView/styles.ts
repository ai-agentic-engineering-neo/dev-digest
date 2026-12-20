import type { CSSProperties } from "react";

/** Styles for the CI Runs page. */
export const s = {
  wrap: { padding: 28, display: "flex", flexDirection: "column", gap: 18, maxWidth: 1400 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  h1: { fontSize: 20, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-muted)", margin: "4px 0 0" } satisfies CSSProperties,
  spacer: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  auto: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  filters: { display: "flex", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  filter: { minWidth: 170 } satisfies CSSProperties,
  note: {
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  errors: {
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--crit)",
    fontSize: 13,
    margin: 0,
    listStyle: "none",
  } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
  emptyCta: { textAlign: "center" } satisfies CSSProperties,
};
