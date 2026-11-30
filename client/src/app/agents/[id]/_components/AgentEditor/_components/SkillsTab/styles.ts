import type { CSSProperties } from "react";

/** Co-located styles for SkillsTab. */
export const s = {
  wrap: { maxWidth: 720 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  title: { fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  hint: { fontSize: 13, color: "var(--text-muted)", margin: "6px 0 14px" } satisfies CSSProperties,
  list: { listStyle: "none", margin: "14px 0 0", padding: 0 } satisfies CSSProperties,
  row: (dragging: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    marginBottom: 8,
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    opacity: dragging ? 0.5 : 1,
  }),
  handle: { display: "inline-flex", cursor: "grab", color: "var(--text-muted)" } satisfies CSSProperties,
  handlePlaceholder: { width: 14 } satisfies CSSProperties,
  check: { flex: 1, minWidth: 0 } satisfies CSSProperties,
} as const;
