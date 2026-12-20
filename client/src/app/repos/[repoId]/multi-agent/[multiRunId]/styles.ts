import type { CSSProperties } from "react";

export const s = {
  header: { display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  titleRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  prNumber: { color: "var(--text-muted)", marginRight: 10 } satisfies CSSProperties,
  controls: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  link: { fontSize: 13, color: "var(--accent)" } satisfies CSSProperties,
} as const;
