import type { SmartDiffRole } from "@devdigest/shared";

export const ROLE_LABEL_KEYS = {
  core: "coreLabel",
  tests: "testsLabel",
  wiring: "wiringLabel",
  docs: "docsLabel",
  boilerplate: "boilerplateLabel",
} as const satisfies Record<SmartDiffRole, string>;

export const COLLAPSED_ROLES: readonly SmartDiffRole[] = ["docs", "boilerplate"];
