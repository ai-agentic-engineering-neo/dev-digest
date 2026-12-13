import type { EvalCaseKind } from "@devdigest/shared";
import type { DiffLineKind, RunView } from "./helpers";

/** Width of the editor modal. */
export const MODAL_WIDTH = 1000;

/** Editor input tabs, in display order; `labelKey` resolves under `eval.caseEditor.tabs`. */
export const EDITOR_TABS = [
  { key: "diff", labelKey: "diff" },
  { key: "files", labelKey: "files" },
  { key: "meta", labelKey: "meta" },
] as const;

export type EditorTab = (typeof EDITOR_TABS)[number]["key"];

/** The kinds a manual case can be, in display order. */
export const CASE_KINDS: readonly EvalCaseKind[] = ["must_find", "must_not_flag"];

/** Severity of an inserted "Finding skeleton". */
export const SKELETON_SEVERITY = "WARNING" as const;

/** Server error codes that name a field of the editor. */
export const DIFF_ERROR_CODES: readonly string[] = ["invalid_diff", "case_diff_too_large"];
export const EXPECTED_ERROR_CODES: readonly string[] = ["expectation_not_in_diff", "validation_error"];

/** Rows of the diff and expected-output textareas. */
export const DIFF_ROWS = 16;
export const EXPECTED_ROWS = 18;
export const NOTES_ROWS = 2;

/** The last-run block of a case that has never run. */
export const NEVER_RUN: RunView = { status: "never", expected: 0, predicted: 0, durationMs: null, costUsd: null };

/** Tint of each diff line kind in the preview. */
export const DIFF_LINE_BG: Record<DiffLineKind, string> = {
  add: "color-mix(in srgb, var(--ok) 16%, transparent)",
  del: "color-mix(in srgb, var(--crit) 16%, transparent)",
  hunk: "transparent",
  file: "transparent",
  context: "transparent",
};

/** Text colour of each diff line kind in the preview. */
export const DIFF_LINE_COLOR: Record<DiffLineKind, string> = {
  add: "var(--text-primary)",
  del: "var(--text-primary)",
  hunk: "var(--accent-text)",
  file: "var(--text-muted)",
  context: "var(--text-secondary)",
};
