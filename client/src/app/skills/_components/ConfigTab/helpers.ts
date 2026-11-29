import type { SkillDraft, SkillFields } from "./draft-store";

/** The drafted fields that differ from the saved skill. */
export function changedFields(saved: SkillFields, draft: SkillDraft): Partial<SkillFields> {
  const { note: _note, ...fields } = draft;
  return Object.fromEntries(
    Object.entries(fields).filter(([k, v]) => v !== saved[k as keyof SkillFields]),
  ) as Partial<SkillFields>;
}
