import type { SkillFields } from "./draft-store";

/** Starting values of the creation form. */
export const EMPTY_SKILL: SkillFields = {
  name: "",
  description: "",
  type: "custom",
  body: "",
  enabled: true,
};
