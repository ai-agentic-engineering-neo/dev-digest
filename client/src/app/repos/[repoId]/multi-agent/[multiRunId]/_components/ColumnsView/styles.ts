import type { CSSProperties } from "react";

export const s = {
  row: { display: "flex", gap: 12, overflowX: "auto", paddingBottom: 6 } satisfies CSSProperties,
} as const;
