import type { UpdateSkillInput } from "@devdigest/shared";

/** What the update mutation takes: the skill id and the fields to change. */
export interface IUpdateSkillVariables {
  id: string;
  patch: UpdateSkillInput;
}
