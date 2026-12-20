/** A score at or above this is "ok". */
export const SCORE_OK_AT = 70;
/** A score at or above this (and below ok) is "warn"; lower is "critical". */
export const SCORE_WARN_AT = 50;

/** Findings listed in a column before "+N more". */
export const MAX_COLUMN_FINDINGS = 5;

/** URL state of the results page. */
export const VIEW_PARAM = "view";
export const AGENT_PARAM = "agent";
export const FINDING_PARAM = "finding";

/** Score tone → colour token. */
export const SCORE_TONE_COLOR = {
  ok: "var(--ok)",
  warn: "var(--warn)",
  critical: "var(--crit)",
} as const;

/** Narrowest a column gets before the row scrolls sideways (px). */
export const COLUMN_MIN_WIDTH = 220;

/** Width of the progress placeholder of a running column (%). */
export const RUNNING_PLACEHOLDER_PCT = 40;
