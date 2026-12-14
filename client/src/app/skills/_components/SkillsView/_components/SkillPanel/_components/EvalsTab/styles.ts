import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "grid", gap: 28 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" } satisfies CSSProperties,
  h2: { fontSize: 14, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  /** Long case lists scroll inside the panel. */
  list: {
    margin: 0,
    padding: 0,
    border: "1px solid var(--border)",
    borderRadius: 9,
    background: "var(--bg-elevated)",
    maxHeight: 360,
    overflow: "auto",
  } satisfies CSSProperties,
  banner: {
    padding: "8px 12px",
    borderRadius: 7,
    fontSize: 13,
    color: "var(--warn, var(--text-secondary))",
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  hint: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 10 } satisfies CSSProperties,
} as const;
