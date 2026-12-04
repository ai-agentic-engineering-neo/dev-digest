import type { CSSProperties } from "react";

export const s = {
  header: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "16px 28px 0",
    flexShrink: 0,
  } satisfies CSSProperties,
  iconBox: (color: string): CSSProperties => ({
    width: 28,
    height: 28,
    borderRadius: 7,
    background: `color-mix(in srgb, ${color} 14%, transparent)`,
    color,
    display: "grid",
    placeItems: "center",
  }),
  h1: { fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  tabsBar: { marginTop: 14 } satisfies CSSProperties,
  body: { flex: 1, overflow: "auto", padding: 28, minHeight: 0 } satisfies CSSProperties,
} as const;
