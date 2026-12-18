import type { SmartDiffRole } from "@devdigest/shared";

/** Group display order = server order; kept here for default-open and colours. */
export const DEFAULT_OPEN_ROLES: readonly SmartDiffRole[] = ["core", "tests", "wiring"];

/** Lower = more severe. */
export const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2, INFO: 3 };

/** Group marker colour tokens (CSS variables only). */
export const ROLE_COLOR: Record<SmartDiffRole, string> = {
  core: "var(--accent)",
  tests: "var(--sugg)",
  wiring: "var(--warn)",
  docs: "var(--ok)",
  boilerplate: "var(--text-muted)",
};

/** How long the deep-linked line stays marked. */
export const BRIEF_HIGHLIGHT_MS = 2000;
