import type { CSSProperties } from "react";

/** Co-located styles for ImportFileList. */
export const s = {
  h3: { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", margin: "4px 0 8px" } satisfies CSSProperties,
  list: {
    listStyle: "none",
    margin: "0 0 20px",
    padding: 0,
    border: "1px solid var(--border)",
    borderRadius: 7,
    overflow: "hidden",
  } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 12px",
    borderBottom: "1px solid var(--border)",
    fontSize: 13,
  } satisfies CSSProperties,
  path: (skipped: boolean): CSSProperties => ({
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: skipped ? "var(--text-muted)" : "var(--text-primary)",
    textDecoration: skipped ? "line-through" : undefined,
  }),
  reason: { fontSize: 12, color: "var(--warn)", whiteSpace: "nowrap" } satisfies CSSProperties,
  size: { fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  warning: {
    display: "flex",
    alignItems: "flex-start",
    gap: 8,
    padding: "8px 12px",
    borderBottom: "1px solid var(--border)",
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  warningIcon: { color: "var(--warn)", flexShrink: 0, marginTop: 2 } satisfies CSSProperties,
} as const;
