import type { CSSProperties } from "react";
import { POPOVER_WIDTH } from "./constants";

/** Co-located styles for AgentPicker. */
export const s = {
  root: { position: "relative", display: "inline-block" } satisfies CSSProperties,
  popover: {
    position: "absolute",
    right: 0,
    top: "calc(100% + 6px)",
    width: POPOVER_WIDTH,
    zIndex: 40,
    padding: 12,
    borderRadius: 10,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
    boxShadow: "0 8px 28px rgba(0,0,0,0.28)",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  } satisfies CSSProperties,
  head: { display: "flex", alignItems: "center", justifyContent: "space-between" } satisfies CSSProperties,
  title: {
    fontSize: 11.5,
    fontWeight: 700,
    letterSpacing: "0.08em",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  headActions: { display: "flex", gap: 4 } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 8, maxHeight: 280, overflowY: "auto" } satisfies CSSProperties,
  row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 } satisfies CSSProperties,
  agentName: { color: "var(--text-primary)", fontSize: 13.5 } satisfies CSSProperties,
  estimate: { fontSize: 12, color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  warn: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  footer: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  link: {
    background: "none",
    border: "none",
    padding: 0,
    font: "inherit",
    fontSize: 12.5,
    color: "var(--accent)",
    cursor: "pointer",
    textAlign: "left",
  } satisfies CSSProperties,
} as const;
