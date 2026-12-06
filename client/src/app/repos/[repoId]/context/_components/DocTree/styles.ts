import type { CSSProperties } from "react";

/** Styles for the document tree. */
export const s = {
  list: { listStyle: "none", margin: 0, padding: 0 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    width: "100%",
    padding: "4px 8px",
    border: "none",
    background: "transparent",
    color: "var(--text-primary)",
    fontSize: 13,
    textAlign: "left",
    cursor: "pointer",
    borderRadius: 6,
  } satisfies CSSProperties,
  rowSelected: { background: "var(--bg-hover)" } satisfies CSSProperties,
  name: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
} as const;

/** Left padding of a row at `depth`. */
export const indent = (depth: number): CSSProperties => ({ paddingLeft: 8 + depth * 14 });
