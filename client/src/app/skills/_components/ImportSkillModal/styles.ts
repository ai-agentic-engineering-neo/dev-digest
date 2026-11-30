import type { CSSProperties } from "react";

/** Co-located styles for ImportSkillModal. */
export const s = {
  footer: { display: "flex", gap: 10, justifyContent: "flex-end" } satisfies CSSProperties,
  body: { padding: 24 } satisfies CSSProperties,
  file: { display: "block", marginBottom: 16, fontSize: 13 } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13 } satisfies CSSProperties,
  warning: {
    display: "flex",
    gap: 10,
    padding: "10px 12px",
    marginBottom: 16,
    borderRadius: 7,
    background: "var(--warn-bg)",
    fontSize: 13,
    lineHeight: 1.45,
  } satisfies CSSProperties,
  warningIcon: { color: "var(--warn)", flexShrink: 0 } satisfies CSSProperties,
  skipped: { fontSize: 13, color: "var(--text-secondary)", marginBottom: 16 } satisfies CSSProperties,
  skippedList: {
    margin: "6px 0 0",
    paddingLeft: 18,
    maxHeight: 100,
    overflow: "auto",
  } satisfies CSSProperties,
} as const;
