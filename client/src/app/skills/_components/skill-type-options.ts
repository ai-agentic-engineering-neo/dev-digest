import type { SkillType } from "@devdigest/shared";
import { SKILL_TYPES } from "@/components/skill-type-badge";

/** Options of the skill type select; `t` is the `skills` translator. */
export function skillTypeOptions(t: (key: `listItem.type.${SkillType}`) => string) {
  return SKILL_TYPES.map((value) => ({ value, label: t(`listItem.type.${value}`) }));
}
