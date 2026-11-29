import type { CSSProperties } from "react";

/** Co-located styles for EvidenceBlock. */
export const s = {
  root: {
    border: "1px solid var(--border)",
    borderRadius: 7,
    background: "var(--bg-surface)",
    overflow: "hidden",
  } satisfies CSSProperties,
  head: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "7px 12px",
    borderBottom: "1px solid var(--border)",
    fontSize: 12.5,
  } satisfies CSSProperties,
  icon: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  link: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    color: "var(--accent-text)",
    textDecoration: "none",
    wordBreak: "break-all",
  } satisfies CSSProperties,
  path: { color: "var(--text-secondary)", wordBreak: "break-all" } satisfies CSSProperties,
  pre: {
    margin: 0,
    padding: "10px 12px",
    fontSize: 12.5,
    lineHeight: 1.55,
    overflowX: "auto",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
} as const;
