import type { CSSProperties } from "react";

/** Co-located styles for SkillsListView. */
export const s = {
  layout: { display: "flex", height: "calc(100vh - 52px)" } satisfies CSSProperties,
  main: { flex: 1, minWidth: 0, overflow: "auto", padding: "24px 32px 44px" } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 14, marginBottom: 20 } satisfies CSSProperties,
  h1: { flex: 1, fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
    gap: 14,
    alignItems: "start",
  } satisfies CSSProperties,
} as const;
