import type { CSSProperties } from "react";

/** Co-located styles for SkillFormFields. */
export const s = {
  error: { color: "var(--crit)" } satisfies CSSProperties,
  counter: (over: boolean): CSSProperties => ({
    fontSize: 12,
    color: over ? "var(--crit)" : "var(--text-muted)",
  }),
} as const;
