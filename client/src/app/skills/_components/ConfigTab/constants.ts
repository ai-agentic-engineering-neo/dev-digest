import type { SkillFields } from "@/app/skills/_components/skill-draft";

/** Starting values of the creation form. */
export const EMPTY_SKILL: SkillFields = {
  name: "",
  description: "",
  type: "custom",
  body: "",
  enabled: true,
};
