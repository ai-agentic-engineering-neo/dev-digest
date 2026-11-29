import type { CSSProperties } from "react";

/** Co-located styles for SkillLinkRow. */
export const s = {
  row: ({
    linked,
    enabled,
    dragging,
    over,
  }: {
    linked: boolean;
    enabled: boolean;
    dragging: boolean;
    over: boolean;
  }): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px solid " + (over ? "var(--accent)" : "var(--border)"),
    background: linked ? "var(--bg-elevated)" : "var(--bg-surface)",
    opacity: dragging ? 0.4 : enabled ? 1 : 0.55,
    marginBottom: 6,
  }),
  handle: {
    display: "inline-flex",
    padding: 2,
    border: "none",
    background: "transparent",
    color: "var(--text-muted)",
    cursor: "grab",
    borderRadius: 4,
  } satisfies CSSProperties,
  handleSpacer: { width: 18, flexShrink: 0 } satisfies CSSProperties,
  name: { fontSize: 13, fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  position: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  description: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    color: "var(--text-muted)",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies CSSProperties,
} as const;
