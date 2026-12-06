import type { CSSProperties } from "react";

export const s = {
  body: {
    padding: 20,
    overflowY: "auto",
    fontSize: 14,
  } satisfies CSSProperties,
  muted: { color: "var(--text-muted)", fontSize: 13 } satisfies CSSProperties,
  error: { color: "var(--danger)", fontSize: 13 } satisfies CSSProperties,
} as const;
