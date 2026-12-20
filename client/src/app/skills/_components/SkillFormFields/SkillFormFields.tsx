/* SkillFormFields — name, directive description (with its hint), type and,
   optionally, the Markdown body. Shared by the create modal, the editor's
   Config tab and the import preview; the parent owns the values. */
"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { FormField, SelectInput, TextInput } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import {
  SKILL_BODY_MAX,
  SKILL_DESCRIPTION_MAX,
  SKILL_NAME_MAX,
  SKILL_TYPE_LABEL_KEYS,
  SKILL_TYPES,
} from "@/domains/skills/constants";
import type { SkillFormErrorKeysType, SkillFormValues } from "@/domains/skills/schemas";
import { SkillBodyEditor } from "../SkillBodyEditor";

interface ISkillFormFieldsProps {
  values: SkillFormValues;
  /** Message keys of the errors to show; empty until the user tries to submit. */
  errorKeys: SkillFormErrorKeysType;
  onChange: (patch: Partial<SkillFormValues>) => void;
  /** False when the parent shows the body itself (the import preview). */
  isBodyEditable?: boolean;
  /** Shows the "unsaved" badge in the body editor's file bar. */
  isBodyUnsaved?: boolean;
  /** Body editor height in px; the design's editor is 460. */
  bodyHeight?: number;
}

interface IFieldErrorProps {
  /** Referenced by the field's `aria-describedby`. */
  id: string;
  /** Message key in the `skills` namespace; nothing renders without one. */
  errorKey?: string;
  /** Length limit of the field, passed to the message as `{max}`. */
  max: number;
}

function FieldError({ id, errorKey, max }: IFieldErrorProps) {
  const t = useTranslations("skills");

  if (!errorKey) {
    return null;
  }

  return (
    <p id={id} role="alert" className="mt-1.5 text-xs text-crit">
      {t(errorKey, { max })}
    </p>
  );
}

export function SkillFormFields({
  values,
  errorKeys,
  onChange,
  isBodyEditable = true,
  isBodyUnsaved = false,
  bodyHeight,
}: ISkillFormFieldsProps) {
  const t = useTranslations("skills");
  const fieldId = useId();
  const nameErrorId = `${fieldId}-name-error`;
  const descriptionErrorId = `${fieldId}-description-error`;
  const bodyErrorId = `${fieldId}-body-error`;

  const typeOptions = SKILL_TYPES.map((type) => {
    return { value: type, label: t(SKILL_TYPE_LABEL_KEYS[type]) };
  });

  const handleNameChange = (name: string) => {
    onChange({ name });
  };

  const handleDescriptionChange = (description: string) => {
    onChange({ description });
  };

  const handleTypeChange = (type: string) => {
    onChange({ type: type as SkillType });
  };

  const handleBodyChange = (body: string) => {
    onChange({ body });
  };

  return (
    <>
      <FormField label={t("form.name")} required>
        <TextInput
          value={values.name}
          onChange={handleNameChange}
          placeholder={t("form.namePlaceholder")}
          aria-label={t("form.name")}
          aria-invalid={Boolean(errorKeys.name)}
          aria-describedby={errorKeys.name ? nameErrorId : undefined}
          maxLength={SKILL_NAME_MAX}
          mono
        />
        <FieldError id={nameErrorId} errorKey={errorKeys.name} max={SKILL_NAME_MAX} />
      </FormField>

      <FormField label={t("form.description")} required hint={t("form.descriptionHint")}>
        <TextInput
          value={values.description}
          onChange={handleDescriptionChange}
          placeholder={t("form.descriptionPlaceholder")}
          aria-label={t("form.description")}
          aria-invalid={Boolean(errorKeys.description)}
          aria-describedby={errorKeys.description ? descriptionErrorId : undefined}
          maxLength={SKILL_DESCRIPTION_MAX}
        />
        <FieldError id={descriptionErrorId} errorKey={errorKeys.description} max={SKILL_DESCRIPTION_MAX} />
      </FormField>

      <FormField label={t("form.type")}>
        <SelectInput
          value={values.type}
          onChange={handleTypeChange}
          options={typeOptions}
          aria-label={t("form.type")}
        />
      </FormField>

      {isBodyEditable && (
        <FormField label={t("form.body")} required hint={t("form.bodyHint")}>
          <SkillBodyEditor
            value={values.body}
            onChange={handleBodyChange}
            fileName={`${values.name.trim() || "skill"}.md`}
            isUnsaved={isBodyUnsaved}
            placeholder={t("form.bodyPlaceholder")}
            isInvalid={Boolean(errorKeys.body)}
            ariaDescribedBy={errorKeys.body ? bodyErrorId : undefined}
            height={bodyHeight}
          />
          <FieldError id={bodyErrorId} errorKey={errorKeys.body} max={SKILL_BODY_MAX} />
        </FormField>
      )}
    </>
  );
}
