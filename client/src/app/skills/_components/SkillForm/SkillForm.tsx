"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, TextInput, SelectInput, Textarea } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import type { SkillInput } from "../../../../lib/hooks/skills";
import { LIMITS, SKILL_TYPES } from "./constants";

/** The skill fields, shared by the editor and the import preview. */
export function SkillForm({
  value,
  onChange,
}: {
  value: SkillInput;
  onChange: (next: SkillInput) => void;
}) {
  const t = useTranslations("skills");
  const set = (patch: Partial<SkillInput>) => onChange({ ...value, ...patch });
  const counter = (k: keyof typeof LIMITS) => (
    <span style={{ fontSize: 12, color: value[k].length > LIMITS[k] ? "var(--crit)" : "var(--text-muted)" }}>
      {value[k].length} / {LIMITS[k]}
    </span>
  );
  return (
    <>
      <FormField label={t("form.name")} required right={counter("name")}>
        <TextInput value={value.name} onChange={(name) => set({ name })} aria-label={t("form.name")} />
      </FormField>
      <FormField
        label={t("form.description")}
        hint={t("form.descriptionHint")}
        required
        right={counter("description")}
      >
        <TextInput
          value={value.description}
          onChange={(description) => set({ description })}
          aria-label={t("form.description")}
        />
      </FormField>
      <FormField label={t("form.type")}>
        <SelectInput
          value={value.type}
          onChange={(type) => set({ type: type as SkillType })}
          options={SKILL_TYPES.map((type) => ({ value: type, label: t(`listItem.type.${type}`) }))}
        />
      </FormField>
      <FormField label={t("form.body")} required right={counter("body")}>
        <Textarea value={value.body} onChange={(body) => set({ body })} rows={12} mono />
      </FormField>
    </>
  );
}
