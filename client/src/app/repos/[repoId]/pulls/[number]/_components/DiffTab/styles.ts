import type { CSSProperties } from "react";

/** Co-located styles for DiffTab. */
export const s = {
  muted: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  errorRow: { display: "inline-flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  headerRight: { display: "inline-flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)", margin: "-6px 0 12px" } satisfies CSSProperties,
  groups: { display: "flex", flexDirection: "column", gap: "var(--gap)" } satisfies CSSProperties,
  placeholder: { display: "flex", flexDirection: "column", gap: "var(--gap)" } satisfies CSSProperties,
} as const;
