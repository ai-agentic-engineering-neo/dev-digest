import type { SmartDiffRole } from "@devdigest/shared";

/** Roles whose group starts collapsed (noise the reviewer rarely needs first). */
export const COLLAPSED_ROLES: ReadonlySet<SmartDiffRole> = new Set<SmartDiffRole>(["docs", "boilerplate"]);

/** i18n key (under `prReview.smartDiff`) of each role's group label. */
export const ROLE_LABEL_KEY: Record<
  SmartDiffRole,
  "coreLabel" | "testsLabel" | "wiringLabel" | "docsLabel" | "boilerplateLabel"
> = {
  core: "coreLabel",
  tests: "testsLabel",
  wiring: "wiringLabel",
  docs: "docsLabel",
  boilerplate: "boilerplateLabel",
};

/** How the Files changed tab orders files. */
export type DiffOrder = "smart" | "original";

/** Order the tab opens in. */
export const DEFAULT_DIFF_ORDER: DiffOrder = "smart";
