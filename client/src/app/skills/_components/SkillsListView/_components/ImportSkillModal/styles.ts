import type { CSSProperties } from "react";

/** Co-located styles for ImportSkillModal. */
export const s = {
  footer: { display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center" } satisfies CSSProperties,
  footerLeft: { marginRight: "auto" } satisfies CSSProperties,
  body: { padding: 24 } satisfies CSSProperties,
  hiddenInput: { display: "none" } satisfies CSSProperties,
  pickBox: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 10,
    padding: "36px 24px",
    border: "1px dashed var(--border-strong)",
    borderRadius: 10,
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  pickIcon: { color: "var(--text-muted)" } satisfies CSSProperties,
  pickHint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  error: {
    marginTop: 14,
    padding: "10px 12px",
    borderRadius: 7,
    background: "var(--crit-bg)",
    color: "var(--crit)",
    fontSize: 13,
  } satisfies CSSProperties,
  trust: {
    display: "flex",
    gap: 12,
    padding: "12px 14px",
    borderRadius: 8,
    border: "1px solid var(--warn)",
    background: "var(--warn-bg)",
    marginBottom: 20,
  } satisfies CSSProperties,
  trustIcon: { color: "var(--warn)", flexShrink: 0, marginTop: 2 } satisfies CSSProperties,
  trustTitle: { fontSize: 14, fontWeight: 600, marginBottom: 4 } satisfies CSSProperties,
  trustBody: { fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 } satisfies CSSProperties,
  h3: { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", margin: "0 0 12px" } satisfies CSSProperties,
} as const;
