import type { CSSProperties } from "react";

/**
 * Split-pane layout: left list (fixed width) + right editor (fills the
 * remainder). The AppShell already provides the outer chrome + nav.
 */
export const s = {
  page: { flex: 1, display: "flex", minHeight: 0 } satisfies CSSProperties,

  leftPane: {
    width: 340,
    minWidth: 340,
    borderRight: "1px solid var(--border)",
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
  } satisfies CSSProperties,

  leftHeader: {
    padding: "18px 18px 12px",
    display: "flex",
    alignItems: "center",
    gap: 10,
  } satisfies CSSProperties,

  leftTitle: {
    fontSize: 16,
    fontWeight: 700,
    flex: 1,
  } satisfies CSSProperties,

  search: {
    padding: "0 18px 10px",
  } satisfies CSSProperties,

  searchInner: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "7px 10px",
    borderRadius: 7,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,

  searchIcon: { color: "var(--text-muted)" } satisfies CSSProperties,

  searchInput: {
    flex: 1,
    fontSize: 13,
    background: "transparent",
    border: "none",
    outline: "none",
    color: "var(--text-primary)",
  } satisfies CSSProperties,

  list: {
    flex: 1,
    overflow: "auto",
    padding: "0 18px 18px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  } satisfies CSSProperties,

  rightPane: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    minHeight: 0,
    background: "var(--bg-body)",
  } satisfies CSSProperties,

  emptyRight: {
    flex: 1,
    display: "grid",
    placeItems: "center",
    padding: 40,
  } satisfies CSSProperties,
} as const;

// TYPE_BADGE lives in `client/src/lib/skill-badge.ts` so the agent-editor
// Skills tab can import it without reaching across route _components/.
export { TYPE_BADGE } from "../../../../lib/skill-badge";
