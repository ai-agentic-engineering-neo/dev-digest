import type { CSSProperties } from "react";

/** Styles for the eval case editor. */
export const s = {
  body: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  row: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" } satisfies CSSProperties,
  notice: {
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-hover)",
    fontSize: 13,
  } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, margin: "6px 0 0" } satisfies CSSProperties,
  ok: { color: "var(--ok)", fontSize: 12 } satisfies CSSProperties,
  bad: { color: "var(--crit)", fontSize: 12 } satisfies CSSProperties,
  fileRow: {
    display: "flex",
    justifyContent: "space-between",
    padding: "6px 0",
    borderBottom: "1px solid var(--border)",
    fontSize: 13,
  } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  lastRun: {
    padding: 12,
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    display: "flex",
    flexDirection: "column",
    gap: 4,
    fontSize: 13,
  } satisfies CSSProperties,
  tabPanel: { paddingTop: 12 } satisfies CSSProperties,
  fileList: { listStyle: "none", margin: 0, padding: 0 } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 12, justifyContent: "flex-end" } satisfies CSSProperties,
  expectedHead: { display: "flex", alignItems: "center", gap: 12, marginBottom: 6 } satisfies CSSProperties,
} as const;
