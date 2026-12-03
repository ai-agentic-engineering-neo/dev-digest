import type { CSSProperties } from "react";

/** Shared styles for the right-hand SkillEditor pane (shell + tabs + body). */
export const s = {
  wrap: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0 } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "18px 24px 0",
  } satisfies CSSProperties,
  headerName: {
    fontSize: 18,
    fontWeight: 700,
    fontFamily: "var(--font-mono, ui-monospace)",
  } satisfies CSSProperties,
  headerIconBox: {
    width: 28,
    height: 28,
    borderRadius: 7,
    background: "var(--accent-bg)",
    color: "var(--accent)",
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
  } satisfies CSSProperties,
  headerRight: { marginLeft: "auto", display: "flex", gap: 10 } satisfies CSSProperties,
  tabsBar: { marginTop: 14, borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  body: { flex: 1, overflow: "auto", padding: 24 } satisfies CSSProperties,
  sectionTitle: {
    fontSize: 16,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    gap: 12,
    marginBottom: 6,
  } satisfies CSSProperties,
  sectionDesc: {
    fontSize: 13,
    color: "var(--text-secondary)",
    marginBottom: 16,
  } satisfies CSSProperties,
  bodyEditorFrame: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    overflow: "hidden",
  } satisfies CSSProperties,
  bodyEditorBar: {
    padding: "8px 12px",
    borderBottom: "1px solid var(--border)",
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12,
    color: "var(--text-muted)",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  statCard: {
    padding: 16,
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  } satisfies CSSProperties,
  statLabel: {
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.07em",
    color: "var(--text-muted)",
    fontWeight: 600,
  } satisfies CSSProperties,
  statValue: {
    fontSize: 24,
    fontWeight: 700,
  } satisfies CSSProperties,
} as const;
