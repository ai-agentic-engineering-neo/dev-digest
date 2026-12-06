import type { SpecReadStatus } from "@devdigest/shared";

/** Constants for the Run Trace + Live Log drawer (A5). */

/** Drawer width (px). */
export const DRAWER_WIDTH = 720;

/** Live-log stream viewport height (px). */
export const LOG_HEIGHT = 420;

/** Tab keys (Trace / Live log). */
export const TABS = ["trace", "log"] as const;
export type TraceTab = (typeof TABS)[number];

/** Prompt-assembly block accent colours (by leg). */
export const PROMPT_COLORS = {
  system: "var(--text-muted)",
  skills: "var(--accent)",
  memory: "var(--warn)",
  repoMap: "var(--accent)",
  intent: "var(--accent)",
  specs: "var(--text-secondary)",
  callers: "var(--warn)",
  user: "var(--ok)",
} as const;

/** Message key (under `runs.trace.specStatus`) naming each project-document status. */
export const SPEC_STATUS_KEY: Record<SpecReadStatus, string> = {
  read: "read",
  missing: "missing",
  no_clone: "noClone",
  over_budget: "overBudget",
};
