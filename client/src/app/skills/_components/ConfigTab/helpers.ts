import type { UpdateSkillInput } from "@devdigest/shared";
import type { SkillDraft, SkillFields } from "@/app/skills/_components/skill-draft";

/** The drafted fields that differ from the saved skill. */
export function changedFields(saved: SkillFields, draft: SkillDraft): Partial<SkillFields> {
  const { note: _note, ...fields } = draft;
  return Object.fromEntries(
    Object.entries(fields).filter(([k, v]) => v !== saved[k as keyof SkillFields]),
  ) as Partial<SkillFields>;
}

/** The update request: the changes, with a trimmed name; a note goes only with a changed body. */
export function buildSkillPatch(changes: Partial<SkillFields>, note: string): UpdateSkillInput {
  const trimmed = note.trim();
  return {
    ...changes,
    ...(changes.name !== undefined ? { name: changes.name.trim() } : {}),
    ...(changes.body !== undefined && trimmed ? { note: trimmed } : {}),
  };
}
