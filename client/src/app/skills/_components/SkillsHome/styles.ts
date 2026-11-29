import type { CSSProperties } from "react";

export const s = {
  scroll: { flex: 1, minHeight: 0, overflow: "auto", padding: 24 } satisfies CSSProperties,
  actions: { display: "flex", gap: 10, justifyContent: "center", marginTop: -36 } satisfies CSSProperties,
} as const;
