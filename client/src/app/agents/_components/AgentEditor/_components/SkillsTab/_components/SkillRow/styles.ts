import type { CSSProperties } from "react";

export const s = {
  row: (linked: boolean, dragging: boolean, over: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 11,
    padding: "10px 12px",
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: over ? "dashed" : "solid",
    borderColor: over ? "var(--accent)" : "var(--border)",
    background: linked ? "var(--bg-hover)" : "var(--bg-elevated)",
    opacity: dragging ? 0.4 : linked ? 1 : 0.7,
  }),
  handle: (draggable: boolean): CSSProperties => ({
    display: "inline-flex",
    flexShrink: 0,
    cursor: draggable ? "grab" : "default",
    color: "var(--text-muted)",
  }),
  name: (enabled: boolean): CSSProperties => ({ flex: 1, minWidth: 0, opacity: enabled ? 1 : 0.5 }),
  nameText: { fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  disabled: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  badge: (enabled: boolean): CSSProperties => ({ display: "inline-flex", opacity: enabled ? 1 : 0.5 }),
} as const;
