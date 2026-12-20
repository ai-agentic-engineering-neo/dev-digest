import type { CSSProperties } from "react";

export const s = {
  label: { fontSize: 13, fontWeight: 600, marginBottom: 8 } satisfies CSSProperties,
  triggers: { display: "flex", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  trigger: (on: boolean): CSSProperties => ({
    padding: "6px 12px",
    borderRadius: 7,
    fontSize: 13,
    border: `1px solid ${on ? "var(--accent)" : "var(--border-strong)"}`,
    background: on ? "var(--accent-bg, var(--bg-hover))" : "var(--bg-surface)",
    color: "var(--text-primary)",
  }),
  radios: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  radio: { display: "flex", alignItems: "center", gap: 8, fontSize: 14 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)", margin: "4px 0 0 24px" } satisfies CSSProperties,
  block: {
    padding: "12px 14px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    fontSize: 13,
  } satisfies CSSProperties,
  blockTitle: { fontWeight: 700, marginBottom: 4 } satisfies CSSProperties,
};
