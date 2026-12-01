import { SKILL_TABS, type SkillTab } from "./constants";

/** The `?tab=` value as a tab; anything else is the Config tab. */
export function toSkillTab(value: string | null): SkillTab {
  return SKILL_TABS.find((tab) => tab === value) ?? "config";
}
