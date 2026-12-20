import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  group: { display: "inline-flex", gap: 6 } satisfies CSSProperties,
  option: (pressed: boolean): CSSProperties => ({
    padding: "6px 12px",
    borderRadius: 7,
    fontSize: 13,
    border: `1px solid ${pressed ? "var(--accent)" : "var(--border-strong)"}`,
    background: pressed ? "var(--bg-hover)" : "var(--bg-surface)",
    color: "var(--text-primary)",
    fontWeight: pressed ? 600 : 500,
  }),
  note: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
};
