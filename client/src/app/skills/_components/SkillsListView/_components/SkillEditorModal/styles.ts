import type { CSSProperties } from "react";

/** Co-located styles for SkillEditorModal. */
export const s = {
  footer: { display: "flex", gap: 10, justifyContent: "flex-end", alignItems: "center" } satisfies CSSProperties,
  error: { color: "var(--crit)", fontSize: 13, marginRight: "auto" } satisfies CSSProperties,
  body: { padding: 24 } satisfies CSSProperties,
} as const;
