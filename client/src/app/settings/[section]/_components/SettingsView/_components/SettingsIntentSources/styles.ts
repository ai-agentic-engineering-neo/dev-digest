import type { CSSProperties } from "react";

/** Co-located styles for SettingsIntentSources (allowlist editor). */
export const s = {
  wrap: { maxWidth: 640 } satisfies CSSProperties,
  note: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    marginBottom: 18,
    padding: "12px 16px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    fontSize: 13,
    color: "var(--text-muted)",
    lineHeight: 1.5,
  } satisfies CSSProperties,
  addRow: { display: "flex", gap: 10, alignItems: "flex-start" } satisfies CSSProperties,
  addInput: { flex: 1 } satisfies CSSProperties,
  error: { marginTop: 6, fontSize: 12, color: "var(--danger)" } satisfies CSSProperties,
  list: { marginTop: 18, display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  item: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    fontFamily: "var(--font-mono, monospace)",
    fontSize: 13,
  } satisfies CSSProperties,
} as const;
