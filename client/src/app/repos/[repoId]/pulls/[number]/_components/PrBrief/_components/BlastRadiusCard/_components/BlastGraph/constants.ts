/** SVG viewBox width. */
export const GRAPH_WIDTH = 760;
/** Centre x of each column: symbols, depth-1 callers, depth-2 callers, endpoints/crons. */
export const COLUMN_X = [70, 260, 450, 660] as const;
/** Node width per column (same order as COLUMN_X). */
export const NODE_WIDTH = [110, 130, 130, 150] as const;
/** Node height. */
export const NODE_HEIGHT = 26;
/** Vertical distance between node tops in a column. */
export const ROW_GAP = 36;
/** Top/bottom padding of the graph. */
export const GRAPH_PAD_Y = 24;
/** Max characters of a node label before it is truncated with an ellipsis. */
export const LABEL_MAX = 16;
/** Max caller nodes drawn (depth 1 first); the rest are counted as hidden. */
export const GRAPH_MAX_CALLER_NODES = 30;
