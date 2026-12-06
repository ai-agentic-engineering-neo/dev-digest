import type { CSSProperties } from "react";

/** Styles for the document pane. */
export const s = {
  pane: { display: "flex", flexDirection: "column", gap: 12, minWidth: 0 } satisfies CSSProperties,
  title: { margin: 0, fontSize: 20, fontWeight: 700, color: "var(--text-primary)" } satisfies CSSProperties,
  path: { fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" } satisfies CSSProperties,
  usedBy: {
    alignSelf: "flex-start",
    padding: 0,
    border: "none",
    background: "transparent",
    color: "var(--accent-text)",
    fontSize: 13,
    cursor: "pointer",
  } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  error: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
  agents: { margin: 0, paddingLeft: 18, fontSize: 13 } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
} as const;
