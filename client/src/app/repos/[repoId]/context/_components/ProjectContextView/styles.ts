import type { CSSProperties } from "react";

/** Styles for the Project Context page body. */
export const s = {
  page: { display: "grid", gridTemplateColumns: "minmax(260px, 340px) 1fr", gap: 24, padding: "24px", alignItems: "start" } satisfies CSSProperties,
  left: { display: "flex", flexDirection: "column", gap: 12, minWidth: 0 } satisfies CSSProperties,
  header: { display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  repoName: { margin: 0, fontSize: 16, fontWeight: 700, fontFamily: "var(--font-mono)", color: "var(--accent-text)" } satisfies CSSProperties,
  globs: { margin: 0, padding: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: 6 } satisfies CSSProperties,
  glob: { fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  muted: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  toolbar: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  filter: {
    flex: 1,
    minWidth: 0,
    padding: "6px 10px",
    borderRadius: 6,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    color: "var(--text-primary)",
    fontSize: 13,
  } satisfies CSSProperties,
  notice: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  right: { minWidth: 0 } satisfies CSSProperties,
} as const;
