import type { CSSProperties } from "react";

/** Co-located styles for VersionsTab. */
export const v = {
  list: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 14,
    padding: "12px 16px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  tag: (current: boolean): CSSProperties => ({
    padding: "4px 8px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 600,
    color: current ? "var(--accent-text)" : "var(--text-secondary)",
    background: current ? "var(--accent-bg)" : "var(--bg-hover)",
  }),
  date: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;
