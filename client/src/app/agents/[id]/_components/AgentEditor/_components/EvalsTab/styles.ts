import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "grid", gap: 28 } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", gap: 10, marginBottom: 12 } satisfies CSSProperties,
  h2: { fontSize: 14, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent)", marginLeft: "auto" } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  list: {
    margin: 0,
    padding: 0,
    border: "1px solid var(--border)",
    borderRadius: 9,
    background: "var(--bg-elevated)",
    overflow: "hidden",
  } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 10 } satisfies CSSProperties,
} as const;
