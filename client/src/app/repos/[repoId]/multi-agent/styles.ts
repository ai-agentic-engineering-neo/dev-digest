import type { CSSProperties } from "react";

/** Styles shared by the multi-agent pages. */
export const s = {
  page: { padding: "24px 32px 44px", maxWidth: 1080, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 } satisfies CSSProperties,
  h1: { fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  muted: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
