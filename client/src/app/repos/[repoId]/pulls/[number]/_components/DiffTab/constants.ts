import type { SmartDiffRole } from "@devdigest/shared";

/**
 * Smart Diff groups in display order (core → tests → wiring → docs → boilerplate).
 * `Record<SmartDiffRole, …>` makes typecheck fail when the contract gains or drops a
 * role; keys are `prReview` message keys. docs and boilerplate start collapsed (R2).
 */
export const ROLE_META: Record<SmartDiffRole, { labelKey: string; descriptionKey: string; defaultOpen: boolean }> = {
  core: { labelKey: "smartDiff.coreLabel", descriptionKey: "smartDiff.coreDescription", defaultOpen: true },
  tests: { labelKey: "smartDiff.testsLabel", descriptionKey: "smartDiff.testsDescription", defaultOpen: true },
  wiring: { labelKey: "smartDiff.wiringLabel", descriptionKey: "smartDiff.wiringDescription", defaultOpen: true },
  docs: { labelKey: "smartDiff.docsLabel", descriptionKey: "smartDiff.docsDescription", defaultOpen: false },
  boilerplate: {
    labelKey: "smartDiff.boilerplateLabel",
    descriptionKey: "smartDiff.boilerplateDescription",
    defaultOpen: false,
  },
};

/** Role display order, taken from ROLE_META's key order. */
export const ROLE_ORDER = Object.keys(ROLE_META) as SmartDiffRole[];

/** Smart order (role groups) or Original order (flat GitHub order) (R6). */
export type DiffOrder = "smart" | "original";
