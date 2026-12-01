import type { CSSProperties } from "react";

/** Co-located styles for DiffTab. CSS variables only. */
export const s = {
  headerRight: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } satisfies CSSProperties,
  summary: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  groups: { display: "flex", flexDirection: "column", gap: 18 } satisfies CSSProperties,
} as const;
