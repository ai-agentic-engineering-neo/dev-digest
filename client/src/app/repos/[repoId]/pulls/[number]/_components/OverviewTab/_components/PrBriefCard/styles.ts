import type { CSSProperties } from "react";

/** Opacity of the previous brief while a refresh runs. */
const DIMMED_OPACITY = 0.5;
/** Narrowest column of the Intent / Blast radius cards before they stack. */
const CARD_MIN_WIDTH = 380;

export const s = {
  section: { display: "flex", flexDirection: "column", gap: "calc(var(--gap) + 4px)" } satisfies CSSProperties,
  body: { display: "flex", flexDirection: "column", gap: "var(--gap)" } satisfies CSSProperties,
  cards: {
    display: "grid",
    gridTemplateColumns: `repeat(auto-fit, minmax(${CARD_MIN_WIDTH}px, 1fr))`,
    gap: "calc(var(--gap) + 4px)",
    alignItems: "start",
  } satisfies CSSProperties,
  actions: { display: "inline-flex", alignItems: "center", gap: "var(--gap)" } satisfies CSSProperties,
  muted: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  empty: {
    minHeight: 280,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    gap: "calc(var(--gap) / 2)",
  } satisfies CSSProperties,
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    display: "grid",
    placeItems: "center",
    background: "var(--bg-hover)",
    color: "var(--text-muted)",
    marginBottom: "calc(var(--gap) / 2)",
  } satisfies CSSProperties,
  emptyTitle: { fontSize: 15, fontWeight: 700, color: "var(--text-primary)" } satisfies CSSProperties,
  emptyBody: { margin: 0, maxWidth: 340, fontSize: 13, lineHeight: 1.5, color: "var(--text-muted)", marginBottom: "var(--gap)" } satisfies CSSProperties,
  alert: {
    fontSize: 13,
    color: "var(--text-primary)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    padding: "calc(var(--gap) - 4px) var(--gap)",
    display: "flex",
    alignItems: "center",
    gap: "var(--gap)",
    flexWrap: "wrap",
  } satisfies CSSProperties,
  summary: { margin: 0, fontSize: 14, lineHeight: 1.55, color: "var(--text-primary)" } satisfies CSSProperties,
  notes: { margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 2 } satisfies CSSProperties,
  link: { color: "var(--accent)" } satisfies CSSProperties,
} as const;

/** The brief's top block, dimmed while a refresh is in flight. */
export function contentFor(dimmed: boolean): CSSProperties {
  return dimmed ? { ...s.body, opacity: DIMMED_OPACITY } : s.body;
}
