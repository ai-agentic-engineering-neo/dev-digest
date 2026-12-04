import type { CSSProperties } from "react";
import type { DiffLine } from "../../helpers";

type Kind = DiffLine["kind"];

const ROW_BG: Record<Kind, string> = {
  same: "transparent",
  add: "var(--ok-bg)",
  del: "var(--crit-bg)",
};
const SIGN_COLOR: Record<Kind, string> = {
  same: "var(--text-muted)",
  add: "var(--ok)",
  del: "var(--crit)",
};

export const s = {
  stats: { display: "flex", gap: 12, fontSize: 12, fontWeight: 600, marginBottom: 10 } satisfies CSSProperties,
  added: { color: "var(--ok)" } satisfies CSSProperties,
  removed: { color: "var(--crit)" } satisfies CSSProperties,
  same: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  frame: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    overflow: "auto",
    maxHeight: 520,
    fontSize: 12.5,
    lineHeight: "20px",
  } satisfies CSSProperties,
  row: (kind: Kind): CSSProperties => ({
    display: "grid",
    gridTemplateColumns: "40px 40px 18px 1fr",
    background: ROW_BG[kind],
  }),
  num: {
    textAlign: "right",
    paddingRight: 8,
    color: "var(--text-muted)",
    userSelect: "none",
    borderRight: "1px solid var(--border)",
  } satisfies CSSProperties,
  sign: (kind: Kind): CSSProperties => ({ color: SIGN_COLOR[kind], textAlign: "center", userSelect: "none" }),
  text: { whiteSpace: "pre-wrap", wordBreak: "break-word", paddingRight: 12, color: "var(--text-primary)" } satisfies CSSProperties,
} as const;
