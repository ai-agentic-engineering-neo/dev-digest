import type { CSSProperties } from "react";
import { COLUMN_MIN_WIDTH } from "../../constants";

export const s = {
  card: (color: string): CSSProperties => ({
    minWidth: COLUMN_MIN_WIDTH,
    flex: "1 0 " + COLUMN_MIN_WIDTH + "px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
    padding: 12,
    borderRadius: 8,
    border: "1px solid var(--border)",
    borderTop: `3px solid ${color}`,
    background: "var(--bg-surface)",
  }),
  head: { display: "flex", alignItems: "center", gap: 8, fontWeight: 600 } satisfies CSSProperties,
  name: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } satisfies CSSProperties,
  score: (color: string): CSSProperties => ({ fontWeight: 700, color }),
  sub: { fontSize: 12, color: "var(--text-muted)", display: "flex", gap: 8 } satisfies CSSProperties,
  body: { display: "flex", flexDirection: "column", gap: 8, flex: 1 } satisfies CSSProperties,
  finding: { display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5 } satisfies CSSProperties,
  findingText: { display: "flex", flexDirection: "column", minWidth: 0 } satisfies CSSProperties,
  location: { fontSize: 11.5, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" } satisfies CSSProperties,
  more: { alignSelf: "flex-start" } satisfies CSSProperties,
  error: { fontSize: 12.5, color: "var(--crit)", wordBreak: "break-word" } satisfies CSSProperties,
  muted: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
