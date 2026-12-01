import type { CSSProperties } from "react";

/** Co-located styles for SkillsListView. */
export const s = {
  layout: { display: "flex", height: "calc(100vh - 52px)" } satisfies CSSProperties,
  list: {
    width: 340,
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    borderRight: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  listHead: { padding: "16px 16px 12px" } satisfies CSSProperties,
  titleRow: { display: "flex", alignItems: "center", gap: 10, marginBottom: 12 } satisfies CSSProperties,
  h1: { flex: 1, fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  cards: {
    flex: 1,
    overflow: "auto",
    padding: "0 16px 16px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  } satisfies CSSProperties,
  noMatch: { fontSize: 13, color: "var(--text-muted)", textAlign: "center", padding: 16 } satisfies CSSProperties,
  empty: { flex: 1, display: "flex", alignItems: "center", justifyContent: "center" } satisfies CSSProperties,
} as const;
