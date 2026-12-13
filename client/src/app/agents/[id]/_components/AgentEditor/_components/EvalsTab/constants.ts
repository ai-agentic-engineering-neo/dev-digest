/** Window of the summary cards. */
export const SUMMARY_DAYS = 30;

/** Label key (under `eval.evalsTab.tiles`) of each tile the tab shows. */
export const TILE_LABEL_KEY = {
  recall: "recall",
  precision: "precision",
  grounding_pass_rate: "citation",
  cases_passed: "traces",
} as const;

/** The metric tiles, in order. */
export const TILE_KEYS = ["recall", "precision", "grounding_pass_rate", "cases_passed"] as const;

/** Colour of the traces-passed tile (no metric colour of its own). */
export const TRACES_COLOR = "var(--text)";

/** Icon and colour token of a case row's status marker. */
export const CASE_STATE_ICON = {
  pass: { icon: "CheckCircle", color: "var(--ok)" },
  fail: { icon: "XCircle", color: "var(--crit)" },
  idle: { icon: "Dot", color: "var(--text-muted)" },
} as const;
