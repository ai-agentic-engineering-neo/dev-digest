import type { CSSProperties } from "react";

export const s = {
  wrap: { maxWidth: 720 } satisfies CSSProperties,
  h2: { fontSize: 16, fontWeight: 700, marginBottom: 4 } satisfies CSSProperties,
  caption: { fontSize: 12.5, color: "var(--text-muted)", marginBottom: 14 } satisfies CSSProperties,
  unsaved: { fontSize: 12.5, color: "var(--warn)", marginBottom: 14 } satisfies CSSProperties,
  body: { maxWidth: 680, padding: "4px 2px", overflowWrap: "break-word" } satisfies CSSProperties,
} as const;
