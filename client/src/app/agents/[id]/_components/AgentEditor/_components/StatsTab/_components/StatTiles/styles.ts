import type { CSSProperties } from "react";

/** Co-located styles for StatTiles. */
export const s = {
  row: { display: "flex", gap: 14, flexWrap: "wrap" } satisfies CSSProperties,
  rateValue: { display: "inline-flex", alignItems: "center", gap: 12 } satisfies CSSProperties,
  ring: { display: "inline-flex" } satisfies CSSProperties,
} as const;
