import type { CSSProperties } from "react";

/** Co-located styles for SkillsUsed. */
export const s = {
  wrap: {
    borderRadius: 6,
    border: "1px solid var(--border)",
    marginBottom: 8,
    padding: "8px 12px",
  } satisfies CSSProperties,
  title: { fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 6 } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0 } satisfies CSSProperties,
  row: { display: "flex", alignItems: "center", gap: 10, padding: "3px 0", fontSize: 13 } satisfies CSSProperties,
  name: { fontWeight: 600 } satisfies CSSProperties,
  muted: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  tokens: { marginLeft: "auto", fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;
