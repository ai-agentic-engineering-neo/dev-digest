import { z } from "zod";
import type { SkillType } from "@devdigest/shared";
import { SKILL_BODY_MAX, SKILL_DESCRIPTION_MAX, SKILL_NAME_MAX, SKILL_TYPES } from "./constants";

/**
 * Client-side check of the skill form (create, edit, import confirm). Error
 * messages are message keys in the `skills` namespace; each takes `{max}`.
 * The server validates again.
 */
export const skillFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "form.errors.nameRequired")
    .max(SKILL_NAME_MAX, "form.errors.nameTooLong"),
  description: z
    .string()
    .trim()
    .min(1, "form.errors.descriptionRequired")
    .max(SKILL_DESCRIPTION_MAX, "form.errors.descriptionTooLong"),
  type: z.enum(SKILL_TYPES as [SkillType, ...SkillType[]]),
  body: z
    .string()
    .max(SKILL_BODY_MAX, "form.errors.bodyTooLong")
    .refine((body) => {
      return body.trim().length > 0;
    }, "form.errors.bodyRequired"),
});

export type SkillFormValues = z.infer<typeof skillFormSchema>;

/** Field → message key of its first error. Fields without an error are left out. */
export type SkillFormErrorKeysType = Partial<Record<keyof SkillFormValues, string>>;
