import type { CSSProperties } from "react";

export const s = {
  body: { padding: 24, display: "grid", gap: 16, fontSize: 13 } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600, display: "grid", gap: 6 } satisfies CSSProperties,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } satisfies CSSProperties,
  th: { textAlign: "left", padding: "6px 8px", color: "var(--text-muted)", fontWeight: 600 } satisfies CSSProperties,
  td: { padding: "6px 8px", borderTop: "1px solid var(--border)", verticalAlign: "top" } satisfies CSSProperties,
  scroll: { maxHeight: 280, overflow: "auto" } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13 } satisfies CSSProperties,
  muted: { color: "var(--text-muted)" } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 10 } satisfies CSSProperties,
} as const;
