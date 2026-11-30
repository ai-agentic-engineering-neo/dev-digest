import type { CSSProperties } from "react";

/** Co-located styles for SkillPreview. */
export const s = {
  panel: {
    width: 460,
    flexShrink: 0,
    overflow: "auto",
    padding: 24,
    borderLeft: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  name: { flex: 1, fontSize: 18, fontWeight: 700, overflowWrap: "anywhere" } satisfies CSSProperties,
  meta: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 } satisfies CSSProperties,
  description: { fontSize: 14, color: "var(--text-secondary)", margin: "12px 0" } satisfies CSSProperties,
  actions: { display: "flex", gap: 10 } satisfies CSSProperties,
  body: {
    marginTop: 16,
    paddingTop: 16,
    borderTop: "1px solid var(--border)",
    fontSize: 14,
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
} as const;
