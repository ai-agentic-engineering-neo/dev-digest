import type { CSSProperties } from "react";

/** Narrowest column of the Intent / Blast cards before they stack. */
const CARD_MIN_WIDTH = 380;

export const s = {
  cards: {
    display: "grid",
    gridTemplateColumns: `repeat(auto-fit, minmax(${CARD_MIN_WIDTH}px, 1fr))`,
    gap: "calc(var(--gap) * 3)",
    alignItems: "start",
  } satisfies CSSProperties,
  descriptionBox: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    padding: 18,
    fontSize: 14,
    color: "var(--text-secondary)",
    whiteSpace: "pre-wrap",
    lineHeight: 1.55,
  } satisfies CSSProperties,
} as const;
