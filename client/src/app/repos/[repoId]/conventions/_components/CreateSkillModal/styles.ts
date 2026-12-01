import type { CSSProperties } from "react";

export const s = {
  body: { padding: "20px 24px 4px" } satisfies CSSProperties,
  loading: { display: "flex", flexDirection: "column", gap: 16, paddingBottom: 20 } satisfies CSSProperties,
  error: { fontSize: 12, color: "var(--crit)", marginTop: 8 } satisfies CSSProperties,
  formError: { fontSize: 13, color: "var(--crit)", marginBottom: 16 } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 10 } satisfies CSSProperties,
} as const;
