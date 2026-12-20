import type { CSSProperties } from "react";

export const s = {
  state: { padding: "40px 32px", display: "flex", justifyContent: "center" } satisfies CSSProperties,
} as const;
