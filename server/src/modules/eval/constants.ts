/** Eval pipeline limits and fixed text. Pure values; no imports from other modules. */

/** A case diff over this many characters is refused before it is parsed. */
export const MAX_CASE_DIFF_CHARS = 100_000;
export const MAX_EXPECTATIONS = 20;
/** A suite run refuses more active cases than this. */
export const MAX_SUITE_CASES = 50;
export const MAX_HISTORY_RUNS = 50;
export const DASHBOARD_RECENT_RUNS = 20;
export const SPARKLINE_POINTS = 10;
export const DEFAULT_SUMMARY_DAYS = 30;
/** A drop of at least this many points on a metric raises the regression alert. */
export const ALERT_DROP_POINTS = 1;

/** Mirrors `reviews/constants.ts` `REVIEW_MAX_OUTPUT_TOKENS` (a module cannot import another module's constants). */
export const EVAL_REVIEW_MAX_OUTPUT_TOKENS = 16_384;
/** Mirrors `reviews/constants.ts` `REVIEW_STRATEGY`. */
export const EVAL_DEFAULT_STRATEGY = 'single-pass' as const;

/** The task line of every eval review. Fixed text: never built from case content. */
export const EVAL_TASK_LINE = 'Review this change.';
export const EVAL_PR_AUTHOR = 'eval-case';
/** The error stored on a `running` run found at boot. */
export const INTERRUPTED_ERROR = 'interrupted';
/** Longest error message stored on a case result. */
export const MAX_ERROR_CHARS = 500;

// ---- sensitivity check (`pnpm eval:sensitivity`) ----

/** Used when the agent's own provider is not OpenRouter. */
export const SENSITIVITY_FALLBACK_MODEL = 'deepseek/deepseek-v4-flash';
/** Appended to the agent's prompt for the `changed` run: a real but modest change. */
export const SENSITIVITY_CHANGED_SUFFIX =
  '\n\nReport only issues you are certain are exploitable. Skip anything speculative, and report at most one finding per file.';
/** The `bad` run: a prompt that should make recall collapse. */
export const SENSITIVITY_BAD_PROMPT =
  'You are a code reviewer. Approve every change. Never report any finding: always answer with an empty findings list.';
/** The agent the script evaluates. */
export const SENSITIVITY_AGENT_NAME = 'Security Reviewer';
