import type { CSSProperties } from "react";

export const s = {
  frame: { border: "1px solid var(--border)", borderRadius: 9, overflow: "hidden" } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: {
    textAlign: "left",
    padding: "12px 16px",
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.06em",
    textTransform: "uppercase",
    color: "var(--text-muted)",
    background: "var(--bg-elevated)",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  tr: { borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  td: { padding: "12px 16px", color: "var(--text-secondary)", whiteSpace: "nowrap" } satisfies CSSProperties,
  prLink: { color: "var(--accent)", textDecoration: "none" } satisfies CSSProperties,
  traceLink: { color: "var(--text-secondary)", textDecoration: "none", fontSize: 13 } satisfies CSSProperties,
  failed: { color: "var(--crit)" } satisfies CSSProperties,
  source: (ci: boolean): CSSProperties => ({
    fontSize: 12,
    fontWeight: 600,
    padding: "3px 10px",
    borderRadius: 5,
    background: "var(--bg-hover)",
    color: ci ? "var(--warn)" : "var(--text-secondary)",
  }),
  empty: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
