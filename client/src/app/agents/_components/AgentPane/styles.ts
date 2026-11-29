import type { CSSProperties } from "react";

export const s = {
  header: { display: "flex", alignItems: "center", gap: 10, padding: "14px 24px 0", flexShrink: 0 } satisfies CSSProperties,
  icon: { color: "var(--accent)", flexShrink: 0 } satisfies CSSProperties,
  h1: { fontSize: 17, fontWeight: 700 } satisfies CSSProperties,
  actions: { marginLeft: "auto" } satisfies CSSProperties,
  skeleton: { flex: 1, padding: 24, display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
} as const;
