import type { CSSProperties } from "react";

export const s = {
  wrap: { borderTop: "1px solid var(--border)", paddingTop: "calc(var(--gap) * 0.75)" } satisfies CSSProperties,
  summary: { display: "flex", alignItems: "center", gap: "calc(var(--gap) * 0.75)", cursor: "pointer", fontSize: 13.5 } satisfies CSSProperties,
  list: { listStyle: "none", margin: "calc(var(--gap) * 0.75) 0 0", padding: 0, display: "flex", flexDirection: "column", gap: "calc(var(--gap) / 3)", fontSize: 13 } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
  note: { fontSize: 12.5, color: "var(--text-muted)", marginTop: "calc(var(--gap) * 0.75)" } satisfies CSSProperties,
  error: { fontSize: 12.5, color: "var(--crit)", marginTop: "calc(var(--gap) * 0.75)" } satisfies CSSProperties,
} as const;
