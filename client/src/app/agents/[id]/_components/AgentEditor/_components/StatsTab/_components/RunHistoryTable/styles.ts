import type { CSSProperties } from "react";

/** Co-located styles for RunHistoryTable. */
export const s = {
  scroll: { overflowX: "auto" } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "8px 10px",
    fontSize: 11.5,
    fontWeight: 700,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    borderBottom: "1px solid var(--border)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  thNum: { textAlign: "right" } satisfies CSSProperties,
  td: {
    padding: "9px 10px",
    borderBottom: "1px solid var(--border)",
    color: "var(--text-secondary)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  tdNum: { textAlign: "right", color: "var(--text-primary)" } satisfies CSSProperties,
  timestamp: { display: "inline-flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  prLink: { color: "var(--accent)", fontWeight: 600 } satisfies CSSProperties,
  actions: { textAlign: "right" } satisfies CSSProperties,
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
} as const;
