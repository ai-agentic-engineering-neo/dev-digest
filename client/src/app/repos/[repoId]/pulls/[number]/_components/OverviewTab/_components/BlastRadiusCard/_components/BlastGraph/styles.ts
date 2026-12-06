import type { CSSProperties } from "react";
import type { GraphNodeKind } from "./constants";

const NODE_FILL: Record<GraphNodeKind, string> = {
  symbol: "var(--accent-text)",
  caller: "var(--text-muted)",
  endpoint: "var(--accent-text)",
  cron: "var(--warn)",
};

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: "calc(var(--gap) * 0.75)" } satisfies CSSProperties,
  svg: { width: "100%", height: "auto", maxWidth: 700 } satisfies CSSProperties,
  label: { fontSize: 12, fill: "var(--text-secondary)" } satisfies CSSProperties,
  edge: { stroke: "var(--border)", strokeWidth: 1, fill: "none" } satisfies CSSProperties,
  legend: { display: "flex", gap: "calc(var(--gap) * 1.5)", flexWrap: "wrap", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  legendItem: { display: "inline-flex", alignItems: "center", gap: "calc(var(--gap) / 2)" } satisfies CSSProperties,
  swatch: (kind: GraphNodeKind): CSSProperties => ({
    width: 10,
    height: 10,
    borderRadius: "50%",
    background: NODE_FILL[kind],
    display: "inline-block",
  }),
  dot: (kind: GraphNodeKind): CSSProperties => ({ fill: NODE_FILL[kind] }),
  empty: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
