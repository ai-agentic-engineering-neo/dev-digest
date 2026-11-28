import type { CSSProperties } from "react";

/** Co-located styles for ConventionsView. */
export const s = {
  pageHeader: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 18,
  } satisfies CSSProperties,
  pageTitle: { fontSize: 20, fontWeight: 700, margin: 0 } satisfies CSSProperties,
  pageSubtitle: { fontSize: 13, color: "var(--text-secondary)", margin: "4px 0 0" } satisfies CSSProperties,
  toolbar: {
    display: "flex",
    alignItems: "center",
    gap: 14,
    padding: "10px 0",
    marginBottom: 14,
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  acceptedCount: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
} as const;
