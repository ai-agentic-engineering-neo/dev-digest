import type { CSSProperties } from "react";

export const LINE_HEIGHT = 22;

export const s = {
  frame: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    overflow: "hidden",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 12px",
    borderBottom: "1px solid var(--border)",
    fontSize: 13,
  } satisfies CSSProperties,
  fileName: { fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  fileIcon: { color: "var(--text-muted)" } satisfies CSSProperties,
  tokens: { marginLeft: "auto", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  body: { display: "flex", height: 420 } satisfies CSSProperties,
  gutter: {
    width: 44,
    flexShrink: 0,
    overflow: "hidden",
    padding: "12px 8px 12px 0",
    textAlign: "right",
    color: "var(--text-muted)",
    fontSize: 13,
    lineHeight: `${LINE_HEIGHT}px`,
    userSelect: "none",
    borderRight: "1px solid var(--border)",
  } satisfies CSSProperties,
  textarea: {
    flex: 1,
    resize: "none",
    border: "none",
    outline: "none",
    padding: "12px 14px",
    fontSize: 13,
    lineHeight: `${LINE_HEIGHT}px`,
    background: "transparent",
    color: "var(--text-primary)",
    whiteSpace: "pre",
    overflow: "auto",
  } satisfies CSSProperties,
} as const;
