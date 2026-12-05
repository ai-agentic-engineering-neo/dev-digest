import type { CSSProperties } from "react";

export const s = {
  wrap: { borderTop: "1px solid var(--border)", paddingTop: 10 } satisfies CSSProperties,
  summary: { display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13.5 } satisfies CSSProperties,
  list: { listStyle: "none", margin: "8px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 4, fontSize: 13 } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
  note: { fontSize: 12.5, color: "var(--text-muted)", marginTop: 8 } satisfies CSSProperties,
  error: { fontSize: 12.5, color: "var(--crit)", marginTop: 8 } satisfies CSSProperties,
} as const;
