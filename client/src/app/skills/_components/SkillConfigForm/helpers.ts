import type { Skill } from "@devdigest/shared";
import type { SkillFormState } from "../../../../lib/skills";

export { validateForm, type FormProblem, type SkillFormState } from "../../../../lib/skills";

export const EMPTY_FORM: SkillFormState = {
  name: "",
  description: "",
  type: "rubric",
  body: "",
  enabled: true,
};

export function formFromSkill(skill: Skill | undefined): SkillFormState {
  if (!skill) return EMPTY_FORM;
  return {
    name: skill.name,
    description: skill.description,
    type: skill.type,
    body: skill.body,
    enabled: skill.enabled,
  };
}

export function isDirty(form: SkillFormState, saved: SkillFormState): boolean {
  return (
    form.name !== saved.name ||
    form.description !== saved.description ||
    form.type !== saved.type ||
    form.body !== saved.body ||
    form.enabled !== saved.enabled
  );
}
