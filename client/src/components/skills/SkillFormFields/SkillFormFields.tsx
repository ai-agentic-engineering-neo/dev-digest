/* SkillFormFields — name, description (a directive), type and markdown body. Controlled;
   used by the Skills Lab editor and import modals, and by the Conventions "Create skill" modal
   (which fixes the type, so it hides the type field). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, SelectInput, TextInput, Textarea } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { SKILL_TYPES } from "@/lib/skill-type";
import { SKILL_BODY_MAX, SKILL_DESCRIPTION_MAX, SKILL_NAME_MAX } from "./constants";
import { draftErrors, type DraftError, type DraftField, type SkillDraft } from "./helpers";
import { s } from "./styles";

export function SkillFormFields({
  value,
  onChange,
  bodyHint,
  bodyRows = 14,
  hideType = false,
}: {
  value: SkillDraft;
  onChange: (next: SkillDraft) => void;
  bodyHint: string;
  bodyRows?: number;
  /** Hide the type select when the caller fixes the type (e.g. `convention`). */
  hideType?: boolean;
}) {
  const t = useTranslations("skills");
  // "Required" shows only after a field was edited; "too long" shows at once.
  const [touched, setTouched] = React.useState<Partial<Record<DraftField, true>>>({});
  const errors = draftErrors(value);

  const set = <K extends DraftField>(field: K, v: SkillDraft[K]) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    onChange({ ...value, [field]: v });
  };

  const errorText = (field: DraftField): string | null => {
    const e: DraftError | undefined = errors[field];
    if (!e) return null;
    if (e.kind === "tooLong") return t("editor.tooLong", { count: e.count, max: e.max });
    return touched[field] ? t("editor.required") : null;
  };

  const hint = (field: DraftField, normal?: string) => {
    const err = errorText(field);
    return err ? (
      <span role="alert" style={s.error}>
        {err}
      </span>
    ) : (
      normal
    );
  };

  const counter = (len: number, max: number) => (
    <span className="tnum" style={s.counter(len > max)}>
      {len}/{max}
    </span>
  );

  const typeOptions = SKILL_TYPES.map((v) => ({ value: v, label: t(`listItem.type.${v}`) }));

  return (
    <>
      <FormField label={t("editor.name")} required hint={hint("name")} right={counter(value.name.length, SKILL_NAME_MAX)}>
        <TextInput
          value={value.name}
          onChange={(v) => set("name", v)}
          placeholder={t("editor.namePlaceholder")}
          aria-label={t("editor.name")}
          mono
        />
      </FormField>
      <FormField
        label={t("editor.description")}
        required
        hint={hint("description", t("editor.descriptionHint"))}
        right={counter(value.description.length, SKILL_DESCRIPTION_MAX)}
      >
        <TextInput
          value={value.description}
          onChange={(v) => set("description", v)}
          placeholder={t("editor.descriptionPlaceholder")}
          aria-label={t("editor.description")}
        />
      </FormField>
      {!hideType && (
        <FormField label={t("editor.type")}>
          <SelectInput value={value.type} onChange={(v) => set("type", v as SkillType)} options={typeOptions} mono={false} />
        </FormField>
      )}
      <FormField
        label={t("editor.body")}
        required
        hint={hint("body", bodyHint)}
        right={counter(value.body.length, SKILL_BODY_MAX)}
      >
        <Textarea
          value={value.body}
          onChange={(v) => set("body", v)}
          placeholder={t("editor.bodyPlaceholder")}
          rows={bodyRows}
          mono
        />
      </FormField>
    </>
  );
}
