import type { CSSProperties } from "react";

export const s = {
  skeleton: { flex: 1, padding: 24, display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
} as const;
