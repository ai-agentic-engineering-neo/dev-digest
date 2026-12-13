import type { CSSProperties } from "react";

/** Styles for the document tree. */
export const s = {
  list: { listStyle: "none", margin: 0, padding: 0 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "7px 9px",
    border: "none",
    background: "transparent",
    color: "var(--text-secondary)",
    fontFamily: "var(--font-mono)",
    fontSize: 12,
    textAlign: "left",
    cursor: "pointer",
    borderRadius: 6,
  } satisfies CSSProperties,
  rowSelected: { background: "var(--bg-hover)", color: "var(--text-primary)" } satisfies CSSProperties,
  icon: { display: "inline-flex", flexShrink: 0, color: "var(--text-muted)" } satisfies CSSProperties,
  iconSelected: { display: "inline-flex", flexShrink: 0, color: "var(--accent)" } satisfies CSSProperties,
  name: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
} as const;

/** Left padding of a row at `depth`. */
export const indent = (depth: number): CSSProperties => ({ paddingLeft: 9 + depth * 14 });
