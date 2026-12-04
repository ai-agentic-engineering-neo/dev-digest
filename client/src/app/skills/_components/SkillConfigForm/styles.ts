import type { CSSProperties } from "react";

/** Co-located styles for SkillConfigForm (follows the agent ConfigTab). */
export const s = {
  wrap: { maxWidth: 900 } satisfies CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10, marginBottom: 20 } satisfies CSSProperties,
  h2: { fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  enabledLabel: {
    marginLeft: "auto",
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  fieldError: { fontSize: 12, color: "var(--crit)", marginTop: 6 } satisfies CSSProperties,
  actions: { display: "flex", gap: 10, marginTop: 10, alignItems: "center" } satisfies CSSProperties,
  danger: {
    marginTop: 40,
    padding: 16,
    border: "1px solid var(--crit-bg)",
    borderRadius: 8,
    display: "flex",
    alignItems: "center",
    gap: 16,
  } satisfies CSSProperties,
  dangerText: { flex: 1 } satisfies CSSProperties,
  dangerTitle: { fontSize: 14, fontWeight: 600, marginBottom: 4 } satisfies CSSProperties,
  dangerBody: { fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
