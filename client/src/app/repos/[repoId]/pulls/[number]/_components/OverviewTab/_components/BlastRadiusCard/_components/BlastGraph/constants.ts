export type GraphNodeKind = "symbol" | "caller" | "endpoint" | "cron";

export interface GraphDims {
  /** Left x of each of the three columns (symbols, callers, endpoints and crons). */
  columnX: [number, number, number];
  /** Vertical distance between two rows. */
  rowHeight: number;
  /** Space above the first and below the last row. */
  padY: number;
  /** Width of the whole drawing. */
  width: number;
}

export const GRAPH_DIMS: GraphDims = {
  columnX: [12, 240, 470],
  rowHeight: 28,
  padY: 16,
  width: 700,
};

/** Longest label drawn before it is cut with an ellipsis. */
export const GRAPH_LABEL_MAX = 30;

/** Node radius and label offset from the dot. */
export const NODE_RADIUS = 5;
export const LABEL_OFFSET = 12;

/** Legend order → message key under `blast.legend`. */
export const LEGEND_KINDS: GraphNodeKind[] = ["symbol", "caller", "endpoint", "cron"];
