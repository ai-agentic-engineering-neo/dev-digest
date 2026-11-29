import type { CSSProperties } from "react";
import type { ScopeKind } from "./constants";

/** Uppercase section heading shared by the scope columns and the risk-areas block. */
export const sectionHeading = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  margin: 0,
  fontSize: 12,
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.07em",
} satisfies CSSProperties;

export const s = {
  card: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  headBadges: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  quote: { margin: 0, fontSize: 15, lineHeight: 1.55, fontStyle: "italic", color: "var(--text-primary)" } satisfies CSSProperties,
  scopeGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "calc(var(--gap) * 3)" } satisfies CSSProperties,
  scopeHeading: (kind: ScopeKind): CSSProperties => ({
    ...sectionHeading,
    marginBottom: 8,
    color: kind === "in" ? "var(--ok)" : "var(--text-muted)",
  }),
  scopeList: { listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  scopeItem: { display: "flex", gap: 8, alignItems: "baseline" } satisfies CSSProperties,
  bullet: { width: 4, height: 4, borderRadius: "50%", background: "var(--text-muted)", flexShrink: 0, transform: "translateY(-3px)" } satisfies CSSProperties,
  muted: { color: "var(--text-muted)" } satisfies CSSProperties,
  divider: { border: 0, borderTop: "1px solid var(--border)", margin: 0 } satisfies CSSProperties,
  details: { fontSize: 13 } satisfies CSSProperties,
  detailsSummary: { fontSize: 12.5, color: "var(--text-muted)", cursor: "pointer" } satisfies CSSProperties,
  sources: { display: "flex", flexDirection: "column", gap: 4, margin: "8px 0 0", padding: 0, listStyle: "none" } satisfies CSSProperties,
  source: { display: "flex", gap: 8, alignItems: "baseline", fontSize: 13, color: "var(--text-secondary)", flexWrap: "wrap" } satisfies CSSProperties,
  sourceKind: { fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase" } satisfies CSSProperties,
  sourceNote: { color: "var(--text-muted)" } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  notice: { fontSize: 13, color: "var(--warn)" } satisfies CSSProperties,
  alert: { fontSize: 13, color: "var(--crit)" } satisfies CSSProperties,
} as const;
