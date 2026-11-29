import type { CSSProperties } from "react";

/** Co-located styles for StatsTab (layout rows + shared card chrome). */
export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 16, maxWidth: 1200 } satisfies CSSProperties,
  twoCols: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
    gap: 16,
  } satisfies CSSProperties,
  skeletonTiles: { display: "flex", gap: 14 } satisfies CSSProperties,
} as const;

/** Card chrome shared by the Stats tab cards. */
export const card = {
  root: { minWidth: 0 } satisfies CSSProperties,
  empty: { fontSize: 13.5, color: "var(--text-muted)", padding: "18px 0", lineHeight: 1.5 } satisfies CSSProperties,
  footnote: { fontSize: 12, color: "var(--text-muted)", marginTop: 12 } satisfies CSSProperties,
} as const;
