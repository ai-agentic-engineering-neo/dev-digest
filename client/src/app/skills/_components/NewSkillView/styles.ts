import type { CSSProperties } from "react";

export const s = {
  body: { flex: 1, overflow: "auto", padding: 28, minHeight: 0 } satisfies CSSProperties,
} as const;
