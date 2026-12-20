import type { CSSProperties } from "react";

export const s = {
  card: (color: string, checked: boolean): CSSProperties => ({
    display: "flex",
    flexDirection: "column",
    gap: 6,
    padding: 12,
    borderRadius: 8,
    border: `1px solid ${checked ? color : "var(--border)"}`,
    background: "var(--bg-surface)",
  }),
  head: { display: "flex", alignItems: "center", gap: 8, fontWeight: 600 } satisfies CSSProperties,
  summary: { fontSize: 12.5, color: "var(--text-secondary)", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" } satisfies CSSProperties,
  estimate: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
