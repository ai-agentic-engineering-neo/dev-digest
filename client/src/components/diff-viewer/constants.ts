/** Constants for the DiffViewer. */
import type { Severity } from "@devdigest/shared";

/** Files with this many or fewer changed lines start expanded. */
export const AUTO_EXPAND_MAX_LINES = 200;

/** Matches a unified-diff hunk header, e.g. `@@ -1,2 +1,3 @@`. */
export const HUNK_HEADER_RE = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Severity ordering for picking the highest one (higher wins). */
export const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };

/** Dot colour per severity (static literals: Tailwind can't see concatenated class names). */
export const SEVERITY_DOT_CLASS: Record<Severity, string> = {
  CRITICAL: "bg-crit",
  WARNING: "bg-warn",
  SUGGESTION: "bg-sugg",
};

/** Left stripe on a code line that carries a finding. */
export const SEVERITY_STRIPE_CLASS: Record<Severity, string> = {
  CRITICAL: "border-l-2 border-l-crit",
  WARNING: "border-l-2 border-l-warn",
  SUGGESTION: "border-l-2 border-l-sugg",
};

/** Text colour of the right-hand severity label on a finding line. */
export const SEVERITY_TEXT_CLASS: Record<Severity, string> = {
  CRITICAL: "text-crit",
  WARNING: "text-warn",
  SUGGESTION: "text-sugg",
};

/** Dot colour when there is nothing to flag (muted). */
export const NO_FINDINGS_DOT_CLASS = "bg-text-muted";
