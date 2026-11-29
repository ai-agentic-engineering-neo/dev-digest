export const SKILL_TABS = ["config", "preview", "evals", "stats", "versions"] as const;
export type SkillTab = (typeof SKILL_TABS)[number];

/** The `?tab=` value as a tab; anything else is the Config tab. */
export function toSkillTab(value: string | null): SkillTab {
  return SKILL_TABS.find((tab) => tab === value) ?? "config";
}
