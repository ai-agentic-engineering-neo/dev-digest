import type { IconName } from "@devdigest/ui";

export interface SkillTabDef {
  key: "config" | "preview" | "versions";
  icon: IconName;
}

/** Skill detail tabs. Evals/Stats arrive with M6/M7 (eval + run analytics). */
export const SKILL_TABS: readonly SkillTabDef[] = [
  { key: "config", icon: "Settings" },
  { key: "preview", icon: "Eye" },
  { key: "versions", icon: "History" },
];

export const SKILL_TAB_KEYS: readonly string[] = SKILL_TABS.map((tb) => tb.key);
