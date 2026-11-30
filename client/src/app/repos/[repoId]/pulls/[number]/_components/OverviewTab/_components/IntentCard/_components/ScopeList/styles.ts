import type { CSSProperties } from "react";

export const s = {
  heading: {
    fontSize: 11.5,
    fontWeight: 700,
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    marginBottom: 8,
  } satisfies CSSProperties,
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: 6,
  } satisfies CSSProperties,
  item: {
    display: "flex",
    gap: 8,
    fontSize: 13.5,
    lineHeight: 1.45,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  icon: (color: string): CSSProperties => ({ color, flexShrink: 0, marginTop: 2 }),
  empty: { fontSize: 13.5, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
