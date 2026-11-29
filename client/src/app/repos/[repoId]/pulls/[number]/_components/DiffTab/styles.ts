import type { CSSProperties } from "react";

export const s = {
  toolbar: { display: "flex", gap: 8, marginBottom: 12 } satisfies CSSProperties,
  note: { fontSize: 13, color: "var(--text-muted)", marginBottom: 12 } satisfies CSSProperties,
  groups: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  group: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  header: {
    position: "sticky",
    top: 0,
    zIndex: 2,
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "8px 4px",
    border: "none",
    borderBottom: "1px solid var(--border)",
    background: "var(--bg-primary)",
    color: "var(--text-primary)",
    cursor: "pointer",
    textAlign: "left",
  } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 700 } satisfies CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  findings: { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 } satisfies CSSProperties,
  dot: { width: 8, height: 8, borderRadius: "50%", background: "var(--warn)" } satisfies CSSProperties,
  chevron: (open: boolean): CSSProperties => ({
    transform: open ? "rotate(90deg)" : "none",
    color: "var(--text-muted)",
  }),
} as const;
