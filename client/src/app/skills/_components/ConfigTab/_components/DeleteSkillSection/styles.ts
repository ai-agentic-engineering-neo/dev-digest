import type { CSSProperties } from "react";

export const s = {
  danger: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    marginTop: 24,
    paddingTop: 18,
    borderTop: "1px solid var(--border)",
  } satisfies CSSProperties,
  text: { flex: 1 } satisfies CSSProperties,
  title: { fontSize: 13, fontWeight: 600, color: "var(--crit)" } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)", marginTop: 2 } satisfies CSSProperties,
} as const;
