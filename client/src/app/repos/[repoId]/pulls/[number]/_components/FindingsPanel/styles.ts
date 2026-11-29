import type { CSSProperties } from "react";

/** Co-located styles for FindingsPanel (extracted from inline styles). */
export const s = {
  toolbar: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
    flexWrap: "wrap",
  } satisfies CSSProperties,
  divider: {
    width: 1,
    height: 18,
    background: "var(--border)",
    margin: "0 2px",
  } satisfies CSSProperties,
  counters: { display: "flex", alignItems: "center", gap: 6 } satisfies CSSProperties,
  counterSep: { color: "var(--text-muted)", fontSize: 13 } satisfies CSSProperties,
  /** Active level = its SEV colour (bg + border); others muted while a filter is on.
      No hover styling on purpose: the state must read the same in a screenshot. */
  counter: (active: boolean, filtering: boolean, color: string, bg: string): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 10px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 600,
    letterSpacing: "0.02em",
    cursor: "pointer",
    border: `1px solid ${active ? color : "var(--border)"}`,
    background: active ? bg : "transparent",
    color: active ? color : filtering ? "var(--text-muted)" : "var(--text-secondary)",
  }),
  counterIcon: (active: boolean, filtering: boolean, color: string): CSSProperties => ({
    color: filtering && !active ? "var(--text-muted)" : color,
  }),
  toggleGroup: {
    marginLeft: "auto",
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
} as const;
