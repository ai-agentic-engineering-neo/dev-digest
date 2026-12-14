/** Constants for MultiAgentResults. */

/** localStorage key of the last chosen view mode. */
export const VIEW_MODE_KEY = "dd-multi-agent-view";

export const VIEW_MODES = ["columns", "tabs"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

/** Normal width of one agent column (px); more than 4 columns scroll horizontally. */
export const COLUMN_WIDTH = 300;
