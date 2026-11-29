"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, FormField, Icon, Markdown, SelectInput, TextInput } from "@devdigest/ui";
import type { SkillImportPreview, SkillType } from "@devdigest/shared";
import { SKILL_TYPES } from "@/components/skill-type-badge";
import { SKILL_LIMITS } from "../../../skill-limits";
import { s } from "../../styles";

export type ImportFields = Pick<SkillImportPreview, "name" | "description" | "type">;

export function PreviewStep({
  preview,
  fields,
  onChange,
  invalid,
  error,
}: {
  preview: SkillImportPreview;
  fields: ImportFields;
  onChange: (fields: ImportFields) => void;
  invalid: boolean;
  error?: string;
}) {
  const t = useTranslations("skills");
  return (
    <div style={s.body}>
      <div style={s.banner}>
        <Icon.AlertTriangle size={16} style={s.bannerIcon} />
        <div>
          <div style={s.bannerTitle}>{t("import.trustTitle")}</div>
          {t("import.trustBody")}
        </div>
      </div>
      {preview.warnings.length > 0 && (
        <ul style={s.warnings}>
          {preview.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <FormField label={t("config.name")} required>
        <TextInput
          value={fields.name}
          onChange={(name) => onChange({ ...fields, name })}
          aria-label={t("config.name")}
          maxLength={SKILL_LIMITS.name}
          mono
        />
      </FormField>
      <FormField label={t("config.description")} hint={t("config.descriptionHint")}>
        <TextInput
          value={fields.description}
          onChange={(description) => onChange({ ...fields, description })}
          aria-label={t("config.description")}
          maxLength={SKILL_LIMITS.description}
        />
      </FormField>
      <FormField label={t("config.type")}>
        <SelectInput
          value={fields.type}
          onChange={(type) => onChange({ ...fields, type: type as SkillType })}
          options={SKILL_TYPES.map((v) => ({ value: v, label: t(`listItem.type.${v}`) }))}
          mono={false}
        />
      </FormField>
      <FormField label={t("import.bodyLabel")}>
        <div className="dd-md-doc" style={s.preview}>
          <Markdown>{preview.body}</Markdown>
        </div>
      </FormField>
      {preview.ignored_files.length > 0 && (
        <FormField label={t("import.ignoredTitle")}>
          <ul style={s.ignored}>
            {preview.ignored_files.map((f) => (
              <li key={f.path} style={s.ignoredRow}>
                <span className="mono" style={s.ignoredPath}>
                  {f.path}
                </span>
                <Badge color={f.reason === "executable" ? "var(--crit)" : "var(--text-muted)"}>
                  {t(`import.reason.${f.reason}`)}
                </Badge>
              </li>
            ))}
          </ul>
        </FormField>
      )}
      {invalid && (
        <div role="alert" style={s.error}>
          {t("import.invalid")}
        </div>
      )}
      {error && (
        <div role="alert" style={s.error}>
          {error}
        </div>
      )}
    </div>
  );
}
