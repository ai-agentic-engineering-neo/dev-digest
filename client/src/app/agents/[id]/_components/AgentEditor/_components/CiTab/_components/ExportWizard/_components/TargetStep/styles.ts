import type { CSSProperties } from "react";

export const s = {
  cards: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 } satisfies CSSProperties,
  card: (selected: boolean, available: boolean): CSSProperties => ({
    textAlign: "left",
    padding: 14,
    borderRadius: 10,
    border: `1px solid ${selected ? "var(--accent)" : "var(--border-strong)"}`,
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    display: "flex",
    flexDirection: "column",
    gap: 6,
    opacity: available ? 1 : 0.6,
    cursor: available ? "pointer" : "not-allowed",
  }),
  cardHead: { display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 14 } satisfies CSSProperties,
  desc: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600, marginBottom: 6 } satisfies CSSProperties,
};
