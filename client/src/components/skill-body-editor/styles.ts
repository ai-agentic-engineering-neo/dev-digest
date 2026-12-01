import type { CSSProperties } from "react";
import type { SegmentKind } from "./highlight";

const BOX_HEIGHT = 460;
const GUTTER = 40;
const GUTTER_GAP = 14;
const LINE_HEIGHT = 21;
const PAD_Y = 10;

/** Every property that affects glyph placement. Both layers must share it exactly. */
const TEXT: CSSProperties = {
  margin: 0,
  fontSize: 12.5,
  lineHeight: `${LINE_HEIGHT}px`,
  letterSpacing: 0,
  fontWeight: 400,
  fontVariantLigatures: "none",
  textRendering: "auto",
  tabSize: 4,
  whiteSpace: "pre-wrap",
  overflowWrap: "break-word",
  wordBreak: "normal",
};

export const s = {
  box: (invalid: boolean): CSSProperties => ({
    display: "flex",
    flexDirection: "column",
    height: BOX_HEIGHT,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: invalid ? "var(--crit)" : "var(--border-strong)",
    borderRadius: 8,
    overflow: "hidden",
    background: "var(--bg-surface)",
  }),
  head: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "9px 14px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  headIcon: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  filename: {
    fontSize: 12.5,
    fontWeight: 600,
    color: "var(--text-primary)",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies CSSProperties,
  tokens: { marginLeft: "auto", fontSize: 11, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  scroll: { flex: 1, minHeight: 0, overflow: "auto", display: "flex", flexDirection: "column" } satisfies CSSProperties,
  /** Fills the box when the text is short and grows with it, so both layers scroll as one. */
  layers: { position: "relative", flex: "1 0 auto" } satisfies CSSProperties,
  highlight: {
    ...TEXT,
    paddingTop: PAD_Y,
    paddingBottom: PAD_Y,
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  row: (list: boolean): CSSProperties => ({
    position: "relative",
    paddingLeft: GUTTER,
    paddingRight: 12,
    minHeight: LINE_HEIGHT,
    color: list ? "var(--text-secondary)" : undefined,
  }),
  lineNo: {
    position: "absolute",
    left: 0,
    top: 0,
    width: GUTTER,
    paddingRight: GUTTER_GAP,
    textAlign: "right",
    color: "var(--text-muted)",
    userSelect: "none",
  } satisfies CSSProperties,
  placeholder: { color: "var(--text-muted)" } satisfies CSSProperties,
  textarea: {
    ...TEXT,
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    paddingTop: PAD_Y,
    paddingBottom: PAD_Y,
    paddingLeft: GUTTER,
    paddingRight: 12,
    border: "none",
    outlineOffset: -2,
    resize: "none",
    overflow: "hidden",
    background: "transparent",
    color: "transparent",
    caretColor: "var(--text-primary)",
  } satisfies CSSProperties,
  // Paint only: a real bold weight could change glyph widths and misplace the caret.
  segment: {
    text: {},
    heading: { color: "var(--accent-text)", WebkitTextStroke: "0.45px currentColor" },
    marker: {},
    bold: { WebkitTextStroke: "0.45px currentColor" },
    code: { color: "var(--text-secondary)" },
  } satisfies Record<SegmentKind, CSSProperties>,
  error: { fontSize: 12, color: "var(--crit)", marginTop: 8 } satisfies CSSProperties,
} as const;
