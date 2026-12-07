/** The four columns of the graph, left to right. */
export const COLUMNS = ["changed", "callers", "endpoints", "crons"] as const;

/** Layout, in SVG units. A column starts every `COLUMN_GAP`; a row every `ROW_HEIGHT`. */
export const COLUMN_GAP = 260;
export const NODE_WIDTH = 200;
export const ROW_HEIGHT = 52;
export const NODE_HEIGHT = 44;
/** Space above the first row for the column headings, and around the drawing. */
export const HEADER_HEIGHT = 28;
export const PADDING = 8;
/** Longer labels are cut with an ellipsis; the node's <title> keeps the full text. */
export const MAX_LABEL_CHARS = 28;
