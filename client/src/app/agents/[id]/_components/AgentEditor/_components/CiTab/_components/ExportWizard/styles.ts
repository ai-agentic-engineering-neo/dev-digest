import type { CSSProperties } from "react";

/** Styles for the export wizard shell. */
export const s = {
  stepsBar: { padding: "16px 24px", borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  body: { padding: 24, display: "flex", flexDirection: "column", gap: 16, minHeight: 320 } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  spacer: { marginLeft: "auto", display: "flex", gap: 10 } satisfies CSSProperties,
  confirm: {
    padding: "12px 14px",
    borderRadius: 8,
    border: "1px solid var(--warn)",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    fontSize: 13,
  } satisfies CSSProperties,
  confirmTitle: { fontWeight: 700 } satisfies CSSProperties,
  confirmActions: { display: "flex", gap: 8 } satisfies CSSProperties,
};
