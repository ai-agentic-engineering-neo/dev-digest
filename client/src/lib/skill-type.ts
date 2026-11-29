/* Skill type display shared by the Skills page and the agent editor's Skills tab.
   Type-only import from @devdigest/shared on purpose (see lib/severity.ts). */
import type { SkillType } from "@devdigest/shared";

// Record<SkillType, …> makes typecheck fail if the contract gains or drops a type.
const TYPE_COLOR: Record<SkillType, string> = {
  rubric: "var(--accent)",
  convention: "var(--ok)",
  security: "var(--crit)",
  custom: "var(--text-secondary)",
};

/** Contract skill types in display order. */
export const SKILL_TYPES = Object.keys(TYPE_COLOR) as readonly SkillType[];

/** Badge colour for a skill type (unknown → secondary text). */
export function skillTypeColor(type: SkillType): string {
  return TYPE_COLOR[type] ?? "var(--text-secondary)";
}
