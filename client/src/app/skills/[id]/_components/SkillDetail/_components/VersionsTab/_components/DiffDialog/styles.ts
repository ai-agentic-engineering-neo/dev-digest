import type { CSSProperties } from "react";

export const s = {
  body: { maxHeight: "70vh", overflow: "auto", background: "var(--code-bg)" } satisfies CSSProperties,
  identical: { padding: "24px", fontSize: 13, color: "var(--text-muted)" } satisfies CSSProperties,
  code: { padding: "10px 0", fontSize: 12.5, lineHeight: 1.6 } satisfies CSSProperties,
  line: {
    same: { display: "flex", padding: "0 16px", color: "var(--text-secondary)" },
    add: { display: "flex", padding: "0 16px", textDecoration: "none", background: "var(--code-add)", color: "var(--code-add-text)" },
    del: { display: "flex", padding: "0 16px", textDecoration: "none", background: "var(--code-del)", color: "var(--code-del-text)" },
  } satisfies Record<string, CSSProperties>,
  sign: { width: 18, flexShrink: 0, userSelect: "none" } satisfies CSSProperties,
  text: { whiteSpace: "pre-wrap", overflowWrap: "anywhere", minWidth: 0 } satisfies CSSProperties,
} as const;
