import type { ConventionSkillDraft, CreateConventionSkillInput } from "@devdigest/shared";
import { cleanDraft, type SkillDraft } from "@/components/skills/SkillFormFields/helpers";

/** The server's draft as editable form state. The type is fixed: the server saves `convention`. */
export function toSkillDraft(d: ConventionSkillDraft): SkillDraft {
  return { name: d.name, description: d.description, type: "convention", body: d.body };
}

/** Trimmed request body; `type` is not sent (the server sets type and source). */
export function toCreateInput(d: SkillDraft, enabled: boolean): CreateConventionSkillInput {
  const { name, description, body } = cleanDraft(d);
  return { name, description, body, enabled };
}
