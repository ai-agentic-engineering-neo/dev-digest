import type { CSSProperties } from "react";
import { PANEL_WIDTH } from "./constants";

export const s = {
  wrap: { position: "relative", display: "inline-flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  merged: { opacity: 0.6 } satisfies CSSProperties,
  link: { fontSize: 12.5, color: "var(--accent)", whiteSpace: "nowrap" } satisfies CSSProperties,
  panel: {
    position: "absolute",
    top: "calc(100% + 6px)",
    right: 0,
    width: PANEL_WIDTH,
    zIndex: 20,
    background: "var(--bg-elevated)",
    border: "1px solid var(--border-strong)",
    borderRadius: 8,
    padding: 10,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  } satisfies CSSProperties,
  note: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  warn: { fontSize: 12.5, color: "var(--warn)" } satisfies CSSProperties,
  row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, width: "100%" } satisfies CSSProperties,
  rowText: { display: "flex", flexDirection: "column", minWidth: 0 } satisfies CSSProperties,
  model: { fontSize: 11.5, color: "var(--text-muted)" } satisfies CSSProperties,
  estimate: { fontSize: 11.5, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } satisfies CSSProperties,
} as const;
