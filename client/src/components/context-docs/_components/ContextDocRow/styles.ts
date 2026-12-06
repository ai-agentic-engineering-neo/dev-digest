import type { CSSProperties } from "react";

export const s = {
  row: (dragging: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    opacity: dragging ? 0.5 : 1,
  }),
  handle: (enabled: boolean): CSSProperties => ({
    display: "inline-flex",
    padding: 2,
    border: "none",
    background: "none",
    color: "var(--text-muted)",
    cursor: enabled ? "grab" : "default",
    opacity: enabled ? 1 : 0.35,
  }),
  path: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
    minWidth: 0,
    flex: 1,
  } satisfies CSSProperties,
  name: {
    fontSize: 14,
    color: "var(--text-primary)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  dir: {
    fontSize: 12,
    color: "var(--text-muted)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  right: {
    marginLeft: "auto",
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  } satisfies CSSProperties,
  tokens: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  missing: { fontSize: 12, color: "var(--danger)" } satisfies CSSProperties,
  inherited: {
    fontSize: 12,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
} as const;
