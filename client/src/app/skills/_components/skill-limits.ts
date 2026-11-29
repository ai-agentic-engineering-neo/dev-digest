/** Limits of `CreateSkillInput` / `UpdateSkillInput` (see server/specs/m2-skills.md). */
export const SKILL_LIMITS = { name: 80, description: 500, body: 32_000, note: 200 } as const;

export function isValidName(name: string): boolean {
  const { length } = name.trim();
  return length > 0 && length <= SKILL_LIMITS.name;
}

export function isValidDescription(description: string): boolean {
  return description.length <= SKILL_LIMITS.description;
}

/** Whether the API would accept these fields. */
export function isValidSkill(fields: { name: string; description: string; body: string }): boolean {
  return (
    isValidName(fields.name) &&
    isValidDescription(fields.description) &&
    fields.body.length > 0 &&
    fields.body.length <= SKILL_LIMITS.body
  );
}
