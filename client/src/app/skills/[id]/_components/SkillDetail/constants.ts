export const SKILL_TABS = ["config", "preview", "evals", "stats", "versions"] as const;
export type SkillTab = (typeof SKILL_TABS)[number];
