import type { CSSProperties } from "react";

export const s = {
  section: { border: "1px solid var(--border)", borderRadius: 8, padding: "8px 12px" } satisfies CSSProperties,
  summary: { display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontSize: 13.5 } satisfies CSSProperties,
  count: { color: "var(--text-muted)", fontSize: 12.5 } satisfies CSSProperties,
  callers: { listStyle: "none", margin: "8px 0", padding: 0, display: "flex", flexDirection: "column", gap: 4, fontSize: 13 } satisfies CSSProperties,
  callerName: { color: "var(--text-secondary)", marginRight: 8 } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
  chips: { display: "flex", gap: 6, flexWrap: "wrap" } satisfies CSSProperties,
  endpointChip: { color: "var(--accent-text)", background: "var(--accent-bg)" } satisfies CSSProperties,
  cronChip: { color: "var(--warn)", background: "var(--warn-bg)" } satisfies CSSProperties,
} as const;
