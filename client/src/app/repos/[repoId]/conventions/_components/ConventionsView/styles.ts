import type { CSSProperties } from "react";

export const s = {
  container: { padding: "24px 32px 44px", maxWidth: 1200, margin: "0 auto" } satisfies CSSProperties,
  header: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: 16,
    marginBottom: 20,
  } satisfies CSSProperties,
  titles: { minWidth: 0 } satisfies CSSProperties,
  h1: { fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  subtitle: { fontSize: 14, color: "var(--text-secondary)", marginTop: 4 } satisfies CSSProperties,
  actions: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  count: { fontSize: 13, color: "var(--text-muted)", marginRight: 6 } satisfies CSSProperties,
  alert: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    padding: "12px 16px",
    marginBottom: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "var(--crit)",
    background: "var(--crit-bg)",
    fontSize: 13.5,
  } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
} as const;
