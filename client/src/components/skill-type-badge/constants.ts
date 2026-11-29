import type { SkillType } from "@devdigest/shared";

/** Display order of skill types (editor select, filters). */
export const SKILL_TYPES: readonly SkillType[] = ["rubric", "convention", "security", "custom"];

/** Theme token per skill type (design: rubric blue, convention green, security red, custom grey). */
export const SKILL_TYPE_COLOR: Record<SkillType, string> = {
  rubric: "var(--accent)",
  convention: "var(--ok)",
  security: "var(--crit)",
  custom: "var(--text-muted)",
};
