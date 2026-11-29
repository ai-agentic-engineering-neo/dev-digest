import type { SkillType } from "@devdigest/shared";

/** The editor's draft of a skill (create or edit). */
export interface SkillFormValues {
  name: string;
  description: string;
  type: SkillType;
  body: string;
  enabled: boolean;
}
