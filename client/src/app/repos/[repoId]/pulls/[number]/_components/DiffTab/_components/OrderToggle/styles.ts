import type { CSSProperties } from "react";

export const s = {
  wrap: {
    display: "inline-flex",
    padding: 2,
    gap: 2,
    border: "1px solid var(--border)",
    borderRadius: 7,
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  option: (active: boolean, disabled = false): CSSProperties => ({
    border: "none",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    padding: "4px 10px",
    borderRadius: 5,
    fontSize: 12,
    fontWeight: 600,
    color: active ? "var(--text-primary)" : "var(--text-muted)",
    background: active ? "var(--bg-elevated)" : "transparent",
  }),
};
