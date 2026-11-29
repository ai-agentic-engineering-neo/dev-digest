import type { CSSProperties } from "react";

export const s = {
  wrap: { flex: 1, display: "grid", placeItems: "center", padding: 40 } satisfies CSSProperties,
  content: { textAlign: "center", maxWidth: 380 } satisfies CSSProperties,
  iconBox: {
    width: 64,
    height: 64,
    borderRadius: 16,
    margin: "0 auto 18px",
    background: "var(--bg-elevated)",
    border: "1px solid var(--border)",
    display: "grid",
    placeItems: "center",
    color: "var(--accent)",
  } satisfies CSSProperties,
  title: { fontSize: 18, fontWeight: 700 } satisfies CSSProperties,
  body: { fontSize: 13.5, color: "var(--text-secondary)", marginTop: 8, lineHeight: 1.55 } satisfies CSSProperties,
  actions: { display: "flex", gap: 8, justifyContent: "center", marginTop: 18 } satisfies CSSProperties,
} as const;
