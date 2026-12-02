import type { SmartDiffRole } from "@devdigest/shared";

/** Per-role header meta. The keys resolve under `prReview.smartDiff`. */
export const ROLE_META = {
  core: { labelKey: "coreLabel", hintKey: "coreHint", color: "var(--accent)" },
  tests: { labelKey: "testsLabel", hintKey: "testsHint", color: "var(--role-tests)" },
  wiring: { labelKey: "wiringLabel", hintKey: "wiringHint", color: "var(--warn)" },
  docs: { labelKey: "docsLabel", hintKey: "docsHint", color: "var(--role-docs)" },
  boilerplate: { labelKey: "boilerplateLabel", hintKey: "boilerplateHint", color: "var(--info)" },
} as const satisfies Record<SmartDiffRole, { labelKey: string; hintKey: string; color: string }>;

export const COLLAPSED_ROLES: readonly SmartDiffRole[] = ["docs", "boilerplate"];
