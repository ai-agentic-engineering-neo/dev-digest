import type { CSSProperties } from "react";

/** Co-located styles for GroupedFindings and GroupCard. */
export const s = {
  section: { marginBottom: 18, display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  card: {
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-surface)",
    overflow: "hidden",
  } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", cursor: "pointer" } satisfies CSSProperties,
  headerMain: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  title: { fontSize: 14, fontWeight: 600, color: "var(--text-primary)", wordBreak: "break-word" } satisfies CSSProperties,
  loc: { fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" } satisfies CSSProperties,
  chips: { display: "flex", flexWrap: "wrap", gap: 6 } satisfies CSSProperties,
  chip: {
    fontSize: 11.5,
    padding: "2px 8px",
    borderRadius: 999,
    border: "1px solid var(--border-strong)",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  members: { display: "flex", flexDirection: "column", gap: 10, padding: "0 14px 14px" } satisfies CSSProperties,
  author: { fontSize: 12, color: "var(--text-muted)", marginBottom: 4 } satisfies CSSProperties,
} as const;
