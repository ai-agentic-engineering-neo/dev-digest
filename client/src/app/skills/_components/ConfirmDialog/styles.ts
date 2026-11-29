import type { CSSProperties } from "react";

export const s = {
  footer: { display: "flex", justifyContent: "flex-end", gap: 10 } satisfies CSSProperties,
  body: {
    padding: "18px 24px",
    fontSize: 14,
    lineHeight: 1.55,
    color: "var(--text-secondary)",
    display: "flex",
    flexDirection: "column",
    gap: 12,
  } satisfies CSSProperties,
  warning: {
    padding: "10px 12px",
    borderRadius: 7,
    background: "var(--warn-bg)",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
} as const;
