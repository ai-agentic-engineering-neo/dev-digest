import type { CSSProperties } from "react";

export const s = {
  body: { display: "flex", flexDirection: "column", gap: "var(--gap)" } satisfies CSSProperties,
  stats: { display: "flex", gap: "calc(var(--gap) * 1.5)", flexWrap: "wrap" } satisfies CSSProperties,
  stat: { display: "flex", flexDirection: "column", gap: "calc(var(--gap) / 6)" } satisfies CSSProperties,
  statValue: { fontSize: 20, fontWeight: 700, color: "var(--text-primary)" } satisfies CSSProperties,
  statLabel: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  notice: { fontSize: 13, color: "var(--warn)" } satisfies CSSProperties,
  note: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  toolbar: { display: "flex", alignItems: "center", gap: "calc(var(--gap) / 2)" } satisfies CSSProperties,
  resyncRow: { display: "flex", alignItems: "center", gap: "calc(var(--gap) * 0.75)", flexWrap: "wrap" } satisfies CSSProperties,
  error: { fontSize: 12.5, color: "var(--crit)" } satisfies CSSProperties,
  sections: { display: "flex", flexDirection: "column", gap: "calc(var(--gap) * 0.75)" } satisfies CSSProperties,
} as const;
