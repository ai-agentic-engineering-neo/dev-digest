import type { CSSProperties } from "react";
import type { Line } from "./helpers";

/** Co-located styles for the DiffViewer (extracted from inline styles). */
export const s = {
  list: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  empty: { padding: "24px", fontSize: 14, color: "var(--text-muted)", textAlign: "center" } satisfies CSSProperties,
  fileCard: {
    border: "1px solid var(--border)",
    borderRadius: 7,
    overflow: "hidden",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  fileHeader: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "10px 12px",
    border: "none",
    background: "none",
    font: "inherit",
    color: "inherit",
    textAlign: "left",
    cursor: "pointer",
  } satisfies CSSProperties,
  fileIcon: { color: "var(--text-muted)" } satisfies CSSProperties,
  filePath: {
    fontSize: 13,
    fontWeight: 500,
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  fileStat: { fontSize: 12 } satisfies CSSProperties,
  addText: { color: "var(--code-add-text)" } satisfies CSSProperties,
  delText: { color: "var(--code-del-text)" } satisfies CSSProperties,
  fileBody: {
    borderTop: "1px solid var(--border)",
    padding: "8px 0",
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  noDiff: {
    padding: "14px 18px",
    fontSize: 13,
    color: "var(--text-muted)",
    textAlign: "center",
  } satisfies CSSProperties,
  hunk: {
    fontSize: 12,
    lineHeight: "20px",
    color: "var(--accent-text)",
    background: "var(--accent-bg)",
    padding: "0 14px",
  } satisfies CSSProperties,
  lineNo: {
    width: 44,
    textAlign: "right",
    padding: "0 10px 0 0",
    color: "var(--text-muted)",
    userSelect: "none",
    flexShrink: 0,
  } satisfies CSSProperties,
  /** Rail for the finding cards under a line, aligned with the comment rail. */
  findingCards: {
    margin: "6px 14px 8px 58px",
    display: "flex",
    flexDirection: "column",
    gap: 8,
  } satisfies CSSProperties,
  lineText: {
    flex: 1,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    color: "var(--text-primary)",
    paddingRight: 12,
  } satisfies CSSProperties,
} as const;

/** Chevron rotates 90deg when the file card is open. */
export function chevronFor(open: boolean): CSSProperties {
  return {
    color: "var(--text-muted)",
    transform: open ? "rotate(90deg)" : "none",
    transition: "transform .12s",
  };
}

/**
 * Row background per line kind (add/del tinted, others transparent); a line
 * with a finding also gets a coloured bar on its left edge (inset shadow, not a border).
 */
export function lineRowFor(kind: Line["kind"], findingColor?: string, focused?: boolean): CSSProperties {
  const background = kind === "add" ? "var(--code-add)" : kind === "del" ? "var(--code-del)" : "transparent";
  const row: CSSProperties = { display: "flex", alignItems: "stretch", fontSize: 13, lineHeight: "20px", background };
  if (focused) return { ...row, outline: "2px solid var(--accent)", outlineOffset: -2 };
  return findingColor ? { ...row, boxShadow: `inset 3px 0 0 ${findingColor}` } : row;
}

/** The visible mark of a deep-linked line, in the gutter. */
export const focusMarker: CSSProperties = {
  width: 8,
  flexShrink: 0,
  background: "var(--accent)",
};

/** Gutter sign colour per line kind. */
export function lineSignFor(kind: Line["kind"]): CSSProperties {
  return {
    width: 14,
    textAlign: "center",
    color: kind === "add" ? "var(--code-add-text)" : kind === "del" ? "var(--code-del-text)" : "var(--text-muted)",
    flexShrink: 0,
  };
}

/** Right-side severity label of a line that carries a finding, in the severity colour. */
export function findingLabelFor(color: string): CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "0 12px 0 8px",
    fontSize: 11.5,
    fontWeight: 600,
    flexShrink: 0,
    color,
  };
}

/** File path; with findings it only takes its own width (and truncates) so a dot can sit right after it. */
export function filePathFor(withFindings: boolean): CSSProperties {
  return withFindings ? { ...s.filePath, flex: "0 1 auto" } : s.filePath;
}

/** File stat; with findings it is pushed to the right edge because the path does not stretch. */
export function fileStatFor(withFindings: boolean): CSSProperties {
  return withFindings ? { ...s.fileStat, marginLeft: "auto" } : s.fileStat;
}

/** Dot in a file header: the file has a finding, coloured by its first one. */
export function findingDotFor(color: string): CSSProperties {
  return { width: 8, height: 8, borderRadius: "50%", background: color, flexShrink: 0 };
}
