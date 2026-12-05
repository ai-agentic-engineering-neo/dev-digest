import type { CSSProperties } from "react";

export const s = {
  body: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  stats: { display: "flex", gap: 20, flexWrap: "wrap" } satisfies CSSProperties,
  stat: { display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  statValue: { fontSize: 20, fontWeight: 700, color: "var(--text-primary)" } satisfies CSSProperties,
  statLabel: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  notice: { fontSize: 13, color: "var(--warn)" } satisfies CSSProperties,
  note: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  toolbar: { display: "flex", alignItems: "center", gap: 6 } satisfies CSSProperties,
  resyncRow: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  error: { fontSize: 12.5, color: "var(--crit)" } satisfies CSSProperties,
  sections: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
} as const;
