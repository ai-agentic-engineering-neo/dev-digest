/** Window of the summary cards. */
export const SUMMARY_DAYS = 30;

/** The cards the tab shows, in order; `labelKey` resolves under `eval.cards`. */
export const CARD_LABEL_KEY = {
  recall: "recall",
  precision: "precision",
  grounding_pass_rate: "grounding",
  invalid_citations: "invalidCitations",
  cases_passed: "casesPassed",
} as const;
