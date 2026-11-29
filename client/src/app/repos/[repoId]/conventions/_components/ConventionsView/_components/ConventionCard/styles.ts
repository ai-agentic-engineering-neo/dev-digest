import type { CSSProperties } from "react";

/** Co-located styles for ConventionCard. */
export const s = {
  card: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    padding: "16px 18px",
    border: "1px solid var(--border)",
    borderRadius: 10,
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  tags: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  ruleRow: { display: "flex", alignItems: "flex-start", gap: 10 } satisfies CSSProperties,
  rule: { flex: 1, fontSize: 14.5, lineHeight: 1.5, fontWeight: 500, margin: 0 } satisfies CSSProperties,
  editor: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  textarea: {
    width: "100%",
    resize: "vertical",
    padding: "9px 11px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    fontSize: 14,
    lineHeight: 1.5,
    outline: "none",
  } satisfies CSSProperties,
  editorFoot: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 12.5 } satisfies CSSProperties,
  counter: (over: boolean): CSSProperties => ({
    marginLeft: "auto",
    fontSize: 12,
    color: over ? "var(--crit)" : "var(--text-muted)",
  }),
  footer: { display: "flex", alignItems: "center", gap: 14 } satisfies CSSProperties,
  confidence: { display: "flex", alignItems: "center", gap: 10, flex: 1, maxWidth: 260 } satisfies CSSProperties,
  confidenceLabel: { fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  confidenceBar: { flex: 1 } satisfies CSSProperties,
  confidenceValue: { fontSize: 12, fontWeight: 600, minWidth: 36, textAlign: "right" } satisfies CSSProperties,
  actions: { display: "flex", gap: 8, marginLeft: "auto" } satisfies CSSProperties,
} as const;

/** Status tag colours (CSS variables only). */
export const STATUS_TAG = {
  accepted: { color: "var(--ok)", bg: "var(--ok-bg)" },
  rejected: { color: "var(--crit)", bg: "var(--crit-bg)" },
} as const;
