import type { CSSProperties } from "react";

/** Co-located styles for IntentCard (follows VerdictBanner/styles.ts pattern). */
export const s = {
  card: {
    border: "1px solid var(--border)",
    borderRadius: 10,
    background: "var(--bg-elevated)",
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 14,
  } satisfies CSSProperties,

  header: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap" as const,
  } satisfies CSSProperties,

  headerLabel: {
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: "0.08em",
    color: "var(--text-muted)",
    textTransform: "uppercase" as const,
    display: "flex",
    alignItems: "center",
    gap: 6,
  } satisfies CSSProperties,

  headerSpacer: { flex: 1 } satisfies CSSProperties,

  badge: (bg: string, color: string): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    padding: "2px 8px",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: "0.04em",
    background: bg,
    color,
  }),

  recomputeBtn: {
    background: "transparent",
    border: "none",
    cursor: "pointer",
    color: "var(--text-muted)",
    display: "inline-flex",
    alignItems: "center",
    padding: 4,
    borderRadius: 4,
  } satisfies CSSProperties,

  quotedSummary: {
    fontStyle: "italic",
    fontSize: 14,
    lineHeight: 1.6,
    color: "var(--text-primary)",
    borderLeft: "3px solid var(--border-strong)",
    paddingLeft: 12,
    margin: 0,
  } satisfies CSSProperties,

  scopeGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 24,
  } satisfies CSSProperties,

  scopeCol: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  } satisfies CSSProperties,

  scopeHeader: (color: string): CSSProperties => ({
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.07em",
    textTransform: "uppercase",
    color,
  }),

  scopeList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: 3,
  } satisfies CSSProperties,

  scopeItem: {
    fontSize: 13,
    color: "var(--text-secondary)",
    lineHeight: 1.4,
  } satisfies CSSProperties,

  detailsSection: {
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,

  detailsSummary: {
    cursor: "pointer",
    fontWeight: 500,
    color: "var(--text-muted)",
    fontSize: 12,
    letterSpacing: "0.03em",
    userSelect: "none" as const,
  } satisfies CSSProperties,

  criteriaList: {
    margin: "8px 0 0 16px",
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  } satisfies CSSProperties,
} as const;
