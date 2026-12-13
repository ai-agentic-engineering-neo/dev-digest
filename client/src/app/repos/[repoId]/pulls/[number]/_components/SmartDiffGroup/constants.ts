import type { SmartDiffRole } from "@devdigest/shared";

/** Role → message key under `prReview.smartDiff` (the group's label). */
export const ROLE_LABEL_KEY: Record<SmartDiffRole, string> = {
  core: "coreLabel",
  tests: "testsLabel",
  wiring: "wiringLabel",
  docs: "docsLabel",
  boilerplate: "boilerplateLabel",
};
