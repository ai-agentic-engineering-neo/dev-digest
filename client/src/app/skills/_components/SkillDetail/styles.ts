import type { CSSProperties } from "react";

/** Co-located styles for SkillDetail and its tabs. */
export const s = {
  pane: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column" } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "16px 24px 14px",
    flexShrink: 0,
  } satisfies CSSProperties,
  name: {
    fontSize: 17,
    fontWeight: 600,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  actions: { marginLeft: "auto", display: "flex", gap: 8 } satisfies CSSProperties,
  body: { flex: 1, minHeight: 0, overflow: "auto", padding: "22px 24px 40px" } satisfies CSSProperties,
  h2: { fontSize: 15, fontWeight: 700 } satisfies CSSProperties,
  sub: { fontSize: 13, color: "var(--text-muted)", margin: "6px 0 16px" } satisfies CSSProperties,
  sectionHead: { display: "flex", alignItems: "center", gap: 10, marginBottom: 16 } satisfies CSSProperties,
  markdown: {
    padding: "20px 24px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    fontSize: 14,
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
} as const;
