import type { CSSProperties } from "react";

/** Co-located styles for DiffOrderToggle (same pill look as SeverityFilter). */
export const s = {
  row: { display: "inline-flex", alignItems: "center", gap: 6 } satisfies CSSProperties,
  /** One pill; the pressed one is filled with the accent colour. */
  pill: (active: boolean, disabled: boolean): CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    padding: "3px 10px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 600,
    whiteSpace: "nowrap",
    border: "1px solid var(--accent)",
    background: active ? "var(--accent)" : "transparent",
    color: active ? "var(--bg-primary)" : "var(--accent)",
    opacity: disabled ? 0.45 : 1,
    cursor: disabled ? "default" : "pointer",
    transition: "background .12s, color .12s, opacity .12s",
  }),
} as const;
