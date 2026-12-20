import type { CSSProperties } from "react";

export const s = {
  layout: { display: "grid", gridTemplateColumns: "260px 1fr", gap: 16 } satisfies CSSProperties,
  heading: { fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8 } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  file: (selected: boolean): CSSProperties => ({
    width: "100%",
    textAlign: "left",
    padding: "8px 10px",
    borderRadius: 7,
    border: `1px solid ${selected ? "var(--accent)" : "var(--border)"}`,
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    fontSize: 12,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    wordBreak: "break-all",
  }),
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  secret: {
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--crit)",
    fontSize: 13,
    marginBottom: 10,
  } satisfies CSSProperties,
  error: { display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" } satisfies CSSProperties,
  errorText: { color: "var(--crit)", fontSize: 13, margin: 0 } satisfies CSSProperties,
};
