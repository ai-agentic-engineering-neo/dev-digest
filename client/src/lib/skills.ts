import type { Skill, SkillSource } from "@devdigest/shared";

/**
 * Skill domain helpers shared by the Skills page, the skill editor sidebar and
 * the preview drawer.
 */

/** Sources whose text came from outside the workspace (trust notice / "needs vetting"). */
export const IMPORTED_SOURCES: readonly SkillSource[] = ["imported_file", "imported_url", "community"];

export function isImportedSkill(skill: Pick<Skill, "source">): boolean {
  return IMPORTED_SOURCES.includes(skill.source);
}

/** An imported skill nobody has enabled yet: show "needs vetting". */
export function needsVetting(skill: Pick<Skill, "source" | "enabled">): boolean {
  return isImportedSkill(skill) && !skill.enabled;
}

/**
 * Case-insensitive match on name, description and type. Keeps the server's
 * order (name asc). Blank query → everything.
 */
export function filterSkills(skills: Skill[], query: string): Skill[] {
  const q = query.trim().toLowerCase();
  if (!q) return skills;
  return skills.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      s.type.toLowerCase().includes(q),
  );
}
