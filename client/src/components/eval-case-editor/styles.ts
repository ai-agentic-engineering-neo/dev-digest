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
  ok: { whiteSpace: "nowrap", color: "var(--ok)", fontSize: 12, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: "color-mix(in srgb, var(--ok) 14%, transparent)" } satisfies CSSProperties,
  bad: { whiteSpace: "nowrap", color: "var(--crit)", fontSize: 12, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: "color-mix(in srgb, var(--crit) 14%, transparent)" } satisfies CSSProperties,
  fileRow: {
    display: "flex",
    justifyContent: "space-between",
    padding: "6px 0",
    borderBottom: "1px solid var(--border)",
    fontSize: 13,
  } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  lastRun: (tone: "pass" | "fail" | "none") => {
    const c = tone === "pass" ? "var(--ok)" : tone === "fail" ? "var(--crit)" : null;
    return {
      padding: "10px 14px",
      borderRadius: 8,
      border: `1px solid ${c ?? "var(--border)"}`,
      background: c ? `color-mix(in srgb, ${c} 12%, transparent)` : "var(--bg-surface)",
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
      fontSize: 13,
    } satisfies CSSProperties;
  },
  lastRunHead: (tone: "pass" | "fail" | "none") =>
    ({ color: tone === "pass" ? "var(--ok)" : tone === "fail" ? "var(--crit)" : "var(--text-primary)" }) satisfies CSSProperties,
  tabPanel: { paddingTop: 12 } satisfies CSSProperties,
  fileList: { listStyle: "none", margin: 0, padding: 0 } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  expectedHead: { display: "flex", alignItems: "center", gap: 12, marginBottom: 6 } satisfies CSSProperties,
  expectedSpacer: { marginLeft: "auto" } satisfies CSSProperties,
  columns: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", alignItems: "stretch" } satisfies CSSProperties,
  colLeft: { minWidth: 0, display: "flex", flexDirection: "column", gap: 16, padding: 24, borderRight: "1px solid var(--border)" } satisfies CSSProperties,
  colRight: { minWidth: 0, display: "flex", flexDirection: "column", gap: 16, padding: 24 } satisfies CSSProperties,
  diffPreview: {
    margin: "8px 0 0",
    padding: "8px 0",
    maxHeight: 180,
    overflow: "auto",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    fontSize: 12,
  } satisfies CSSProperties,
  diffLine: (bg: string, color: string) => ({ padding: "0 12px", whiteSpace: "pre", background: bg, color }) satisfies CSSProperties,
  toggleRow: { display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginRight: "auto" } satisfies CSSProperties,
  footerActions: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
} as const;
