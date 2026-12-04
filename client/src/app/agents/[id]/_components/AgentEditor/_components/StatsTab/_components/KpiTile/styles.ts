import type { CSSProperties } from "react";

export const s = {
  tile: {
    flex: 1,
    minWidth: 0,
    background: "var(--bg-elevated)",
    border: "1px solid var(--border)",
    borderRadius: 9,
    padding: 18,
    display: "flex",
    flexDirection: "column",
  } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 22 } satisfies CSSProperties,
  label: {
    fontSize: 12,
    fontWeight: 600,
    color: "var(--text-muted)",
    letterSpacing: "0.05em",
    textTransform: "uppercase",
  } satisfies CSSProperties,
  valueRow: { display: "flex", alignItems: "baseline", gap: 8, marginTop: 10 } satisfies CSSProperties,
  value: { fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  unit: { fontSize: 16, color: "var(--text-muted)", marginLeft: 2 } satisfies CSSProperties,
  below: { marginTop: 10, overflow: "hidden" } satisfies CSSProperties,
} as const;
