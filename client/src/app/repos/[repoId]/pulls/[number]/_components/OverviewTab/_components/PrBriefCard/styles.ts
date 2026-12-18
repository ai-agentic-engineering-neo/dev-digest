import type { CSSProperties } from "react";

export const s = {
  card: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 14,
  } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  title: { margin: 0, fontSize: 13, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase" } satisfies CSSProperties,
  spacer: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  banner: (color: string): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    padding: "8px 12px",
    borderRadius: 6,
    border: `1px solid ${color}`,
    fontSize: 13,
    color: "var(--text-primary)",
  }),
  link: { color: "var(--accent-text)", textDecoration: "underline" } satisfies CSSProperties,
  label: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  summary: { margin: 0, fontSize: 14, lineHeight: 1.55, whiteSpace: "pre-wrap" } satisfies CSSProperties,
  meta: { display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  sources: { margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 4, listStyle: "none" } satisfies CSSProperties,
  source: { display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
} as const;
