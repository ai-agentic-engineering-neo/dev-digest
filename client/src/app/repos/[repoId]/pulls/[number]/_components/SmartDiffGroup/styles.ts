import type { CSSProperties } from "react";

/** Co-located styles for SmartDiffGroup. Colours come from CSS variables and the SEV tokens. */
export const s = {
  card: {
    border: "1px solid var(--border)",
    borderRadius: 7,
    background: "var(--bg-elevated)",
    overflow: "hidden",
  } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "10px 12px",
    border: "none",
    background: "none",
    font: "inherit",
    color: "inherit",
    textAlign: "left",
  } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600, flex: 1 } satisfies CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  body: { padding: 10, borderTop: "1px solid var(--border)" } satisfies CSSProperties,
  /** Chevron rotates 90deg when the group is open. */
  chevron: (open: boolean): CSSProperties => ({
    color: "var(--text-muted)",
    transform: open ? "rotate(90deg)" : "none",
    transition: "transform .12s",
  }),
  /** Header button: inert (default cursor) when the group has no files. */
  headerFor: (empty: boolean): CSSProperties => ({ cursor: empty ? "default" : "pointer", opacity: empty ? 0.6 : 1 }),
  /** Dot carrying the number of files with findings, coloured by the top severity. */
  findingDot: (color: string): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: 18,
    height: 18,
    padding: "0 5px",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
    background: color,
    color: "var(--bg-primary)",
  }),
} as const;
