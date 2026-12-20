import type { CSSProperties } from "react";

const card = {
  padding: "12px 14px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--bg-surface)",
  display: "flex",
  flexDirection: "column",
  gap: 6,
  fontSize: 13,
} satisfies CSSProperties;

export const s = {
  card,
  primaryCard: { ...card, border: "1px solid var(--accent)" } satisfies CSSProperties,
  title: { fontWeight: 700, display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  note: { fontSize: 13, color: "var(--text-secondary)", margin: 0 } satisfies CSSProperties,
  link: { color: "var(--accent-text)", fontSize: 13 } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, margin: 0 } satisfies CSSProperties,
  ok: { color: "var(--ok)", fontSize: 13, margin: 0 } satisfies CSSProperties,
  prompt: {
    padding: "12px 14px",
    borderRadius: 8,
    border: "1px solid var(--warn)",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    fontSize: 13,
  } satisfies CSSProperties,
  actions: { display: "flex", gap: 8 } satisfies CSSProperties,
};
