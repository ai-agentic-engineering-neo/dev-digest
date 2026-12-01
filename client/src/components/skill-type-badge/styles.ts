import type { CSSProperties } from "react";

export const s = {
  sm: { fontSize: 10.5, padding: "1px 7px", borderRadius: 4 },
  md: { fontSize: 10.5, padding: "2px 8px", borderRadius: 5 },
} satisfies Record<string, CSSProperties>;
