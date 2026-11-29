/** Limits of `CreateSkillInput` / `UpdateSkillInput` (see server/specs/m2-skills.md). */
export const SKILL_LIMITS = { name: 80, description: 500, body: 32_000, note: 200 } as const;

/** Whether the API would accept these fields. */
export function isValidSkill(fields: { name: string; description: string; body: string }): boolean {
  const name = fields.name.trim();
  return (
    name.length > 0 &&
    name.length <= SKILL_LIMITS.name &&
    fields.description.length <= SKILL_LIMITS.description &&
    fields.body.length > 0 &&
    fields.body.length <= SKILL_LIMITS.body
  );
}
