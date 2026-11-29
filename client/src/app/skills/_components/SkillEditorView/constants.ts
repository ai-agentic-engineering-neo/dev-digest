import type { IconName } from "@devdigest/ui";

/** Route id that opens the editor in create mode (/skills/new). */
export const NEW_SKILL_ID = "new";

/** Editor tabs (design: Config · Preview · Versions · Stats). `labelKey` is under `skills`. */
export const SKILL_TABS = [
  { key: "config", labelKey: "tabs.config", icon: "Settings" },
  { key: "preview", labelKey: "tabs.preview", icon: "Eye" },
  { key: "versions", labelKey: "tabs.versions", icon: "GitBranch" },
  { key: "stats", labelKey: "tabs.stats", icon: "BarChart" },
] as const satisfies readonly { key: string; labelKey: string; icon: IconName }[];

export type SkillTab = (typeof SKILL_TABS)[number]["key"];

/** Tab shown when ?tab= is missing or unknown. */
export const DEFAULT_SKILL_TAB: SkillTab = "config";

/** Textarea height of the markdown body. */
export const BODY_ROWS = 22;

/** Above this many line pairs the version diff falls back to "replaced" (LCS is O(n·m)). */
export const MAX_DIFF_CELLS = 2_000_000;
