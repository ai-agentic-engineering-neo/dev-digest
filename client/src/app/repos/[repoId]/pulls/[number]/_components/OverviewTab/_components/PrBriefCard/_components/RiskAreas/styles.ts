import type { CSSProperties } from "react";

export const s = {
  block: { display: "flex", flexDirection: "column", gap: "var(--gap)" } satisfies CSSProperties,
  heading: {
    margin: 0,
    display: "flex",
    alignItems: "center",
    gap: "calc(var(--gap) - 2px)",
    fontSize: 11,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  muted: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  pills: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "calc(var(--gap) - 4px)",
  } satisfies CSSProperties,
  item: { display: "flex", flexDirection: "column", gap: "calc(var(--gap) - 4px)", maxWidth: "100%" } satisfies CSSProperties,
  jump: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 2,
    minWidth: 0,
    padding: "5px 9px",
    border: "none",
    background: "transparent",
    color: "inherit",
    textAlign: "left",
    cursor: "pointer",
  } satisfies CSSProperties,
  title: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    fontWeight: 600,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  ref: { fontSize: 10.5, color: "var(--accent-text)", wordBreak: "break-all" } satisfies CSSProperties,
  expand: {
    display: "grid",
    placeItems: "center",
    width: 26,
    flexShrink: 0,
    border: "none",
    borderLeft: "1px solid var(--border)",
    background: "transparent",
    color: "var(--text-muted)",
    cursor: "pointer",
  } satisfies CSSProperties,
  explanation: {
    margin: 0,
    padding: "calc(var(--gap) - 2px) var(--gap)",
    border: "1px solid var(--border)",
    borderRadius: 7,
    background: "var(--bg-surface)",
    fontSize: 12.5,
    lineHeight: 1.55,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
} as const;

/** A risk pill; an open one takes the severity colour as its border. */
export function pillFor(open: boolean, severityColor: string): CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "stretch",
    maxWidth: "100%",
    borderRadius: 7,
    overflow: "hidden",
    border: `1px solid ${open ? severityColor : "var(--border)"}`,
    background: open ? "var(--bg-hover)" : "transparent",
  };
}

/** The kind icon, coloured by severity. */
export function iconFor(severityColor: string): CSSProperties {
  return { display: "inline-flex", flexShrink: 0, color: severityColor };
}

/** The chevron, turned up while the explanation is open. */
export function chevronFor(open: boolean): CSSProperties {
  return { display: "inline-flex", transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" };
}
