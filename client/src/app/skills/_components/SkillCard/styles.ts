import type { CSSProperties } from "react";
import { GOOD_ACCEPT_RATE } from "./constants";

export const s = {
  /** A disabled skill dims the whole card. */
  card: (active: boolean, enabled: boolean): CSSProperties => ({
    padding: 13,
    borderRadius: 8,
    cursor: "pointer",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: active ? "var(--border-strong)" : "var(--border)",
    background: active ? "var(--bg-hover)" : "var(--bg-elevated)",
    opacity: enabled ? 1 : 0.6,
    marginBottom: 8,
  }),
  headerRow: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  name: {
    flex: 1,
    minWidth: 0,
    textAlign: "left",
    background: "none",
    border: "none",
    padding: 0,
    color: "var(--text-primary)",
    fontSize: 12.5,
    fontWeight: 600,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies CSSProperties,
  description: {
    fontSize: 12,
    color: "var(--text-muted)",
    margin: "7px 0",
    lineHeight: 1.4,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies CSSProperties,
  meta: { display: "flex", alignItems: "center", gap: 7 } satisfies CSSProperties,
  source: {
    display: "inline-flex",
    alignItems: "center",
    gap: 3,
    fontSize: 10.5,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  footer: {
    display: "flex",
    gap: 10,
    marginTop: 9,
    paddingTop: 9,
    borderTop: "1px solid var(--border)",
    fontSize: 11,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  /** An unknown rate stays muted. */
  accept: (rate: number | null): CSSProperties =>
    rate == null ? {} : { color: rate >= GOOD_ACCEPT_RATE ? "var(--ok)" : "var(--warn)" },
} as const;
