import type { CSSProperties } from "react";

export const s = {
  section: { border: "1px solid var(--border)", borderRadius: 8, padding: "calc(var(--gap) * 0.75) var(--gap)" } satisfies CSSProperties,
  summary: { display: "flex", alignItems: "center", gap: "calc(var(--gap) * 0.75)", cursor: "pointer", fontSize: 13.5 } satisfies CSSProperties,
  count: { color: "var(--text-muted)", fontSize: 12.5 } satisfies CSSProperties,
  callers: { listStyle: "none", margin: "calc(var(--gap) * 0.75) 0", padding: 0, display: "flex", flexDirection: "column", gap: "calc(var(--gap) / 3)", fontSize: 13 } satisfies CSSProperties,
  callerName: { color: "var(--text-secondary)", marginRight: "calc(var(--gap) * 0.75)" } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
  chips: { display: "flex", gap: "calc(var(--gap) / 2)", flexWrap: "wrap" } satisfies CSSProperties,
  endpointChip: { color: "var(--accent-text)", background: "var(--accent-bg)" } satisfies CSSProperties,
  cronChip: { color: "var(--warn)", background: "var(--warn-bg)" } satisfies CSSProperties,
} as const;
