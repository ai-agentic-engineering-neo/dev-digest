import type { Severity, SmartDiffRole } from "@devdigest/shared";

/** Severity → message key under `prReview.smartDiff.severity` (the word on a finding's line). */
export const SEVERITY_WORD_KEY: Record<Severity, string> = {
  CRITICAL: "blocker",
  WARNING: "warning",
  SUGGESTION: "suggestion",
};

/** Groups that start open; docs and boilerplate open only when they hold a finding. */
export const DEFAULT_OPEN_ROLES: readonly SmartDiffRole[] = ["core", "tests", "wiring"];

/** Role of a PR file the smart-diff response does not list. */
export const FALLBACK_ROLE: SmartDiffRole = "core";
