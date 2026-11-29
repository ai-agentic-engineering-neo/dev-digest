import type { CSSProperties } from "react";

export const s = {
  loading: { padding: 28, display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  wrap: { flex: 1, display: "flex", flexDirection: "column", minHeight: 0 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10, padding: "14px 24px 0" } satisfies CSSProperties,
  h1: {
    fontSize: 16,
    fontWeight: 700,
    minWidth: 0,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies CSSProperties,
  run: { marginLeft: "auto" } satisfies CSSProperties,
  tabs: { marginTop: 12 } satisfies CSSProperties,
  body: { flex: 1, minHeight: 0, overflow: "auto", padding: 24 } satisfies CSSProperties,
} as const;
