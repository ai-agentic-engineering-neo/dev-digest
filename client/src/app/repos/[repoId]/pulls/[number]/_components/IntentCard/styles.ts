import type { CSSProperties } from "react";

export const s = {
  card: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  headRow: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  summary: { margin: 0, fontSize: 14, lineHeight: 1.55, color: "var(--text-primary)" } satisfies CSSProperties,
  lists: { display: "flex", gap: 24, flexWrap: "wrap" } satisfies CSSProperties,
  listBox: { flex: "1 1 240px", minWidth: 0 } satisfies CSSProperties,
  listTitle: { fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 4 } satisfies CSSProperties,
  list: { margin: 0, paddingLeft: 18, fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.5 } satisfies CSSProperties,
  sources: { display: "flex", flexDirection: "column", gap: 4, margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
  source: { display: "flex", gap: 8, alignItems: "baseline", fontSize: 13, color: "var(--text-secondary)", flexWrap: "wrap" } satisfies CSSProperties,
  sourceKind: { fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase" } satisfies CSSProperties,
  sourceNote: { color: "var(--text-muted)" } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  notice: { fontSize: 13, color: "var(--warn)" } satisfies CSSProperties,
  alert: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
} as const;
