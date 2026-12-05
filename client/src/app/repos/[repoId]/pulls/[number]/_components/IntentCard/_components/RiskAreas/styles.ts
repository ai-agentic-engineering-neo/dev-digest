import type { CSSProperties } from "react";
import { sectionHeading } from "../../styles";

export const s = {
  heading: { ...sectionHeading, marginBottom: 8, color: "var(--text-muted)" } satisfies CSSProperties,
  chipList: { display: "flex", flexWrap: "wrap", gap: "var(--gap)", listStyle: "none", padding: 0, margin: 0 } satisfies CSSProperties,
  chip: { display: "inline-flex", alignItems: "center", gap: 8, padding: "5px 12px", borderRadius: 6, border: "1px solid var(--border)", background: "transparent", fontSize: 13, fontWeight: 500, color: "var(--text-secondary)" } satisfies CSSProperties,
  chipIcon: (color: string): CSSProperties => ({ color, flexShrink: 0 }),
} as const;
