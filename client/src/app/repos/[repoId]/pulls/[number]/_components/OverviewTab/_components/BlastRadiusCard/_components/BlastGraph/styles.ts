import type { CSSProperties } from "react";

export const s = {
  wrap: { overflowX: "auto" } satisfies CSSProperties,
  svg: { display: "block", maxWidth: "none" } satisfies CSSProperties,
  heading: {
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    fill: "var(--text-muted)",
  } satisfies CSSProperties,
  node: { outline: "none", cursor: "default" } satisfies CSSProperties,
  rect: {
    fill: "var(--bg-elevated, var(--bg-surface))",
    stroke: "var(--border)",
    strokeWidth: 1,
  } satisfies CSSProperties,
  label: {
    fontSize: 12,
    fontFamily: "var(--font-mono, monospace)",
    fill: "var(--text-primary)",
  } satisfies CSSProperties,
  sub: { fontSize: 10, fontFamily: "var(--font-mono, monospace)", fill: "var(--text-muted)" } satisfies CSSProperties,
  link: { cursor: "pointer" } satisfies CSSProperties,
  edge: { fill: "none", stroke: "var(--border-strong, var(--text-muted))", strokeWidth: 1.2 } satisfies CSSProperties,
  empty: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;

/** Colour of the node's frame per column. */
export const COLUMN_STROKE = {
  changed: "var(--text-muted)",
  callers: "var(--border)",
  endpoints: "var(--accent-text)",
  crons: "var(--warn)",
} as const;

/** Lit or muted, once something is hovered or focused. */
export const mutedStyle = (muted: boolean): CSSProperties => ({ opacity: muted ? 0.25 : 1 });
export const litEdgeStyle = (lit: boolean): CSSProperties => (lit ? { stroke: "var(--accent-text)", strokeWidth: 2 } : {});
