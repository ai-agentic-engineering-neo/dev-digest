"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, FormField, Icon, Markdown, SelectInput, TextInput } from "@devdigest/ui";
import type { SkillImportPreview, SkillType } from "@devdigest/shared";
import {
  isValidDescription,
  isValidName,
  SKILL_LIMITS,
} from "@/app/skills/_components/skill-limits";
import { skillTypeOptions } from "@/app/skills/_components/skill-type-options";
import { s } from "../../styles";

export type ImportFields = Pick<SkillImportPreview, "name" | "description" | "type">;

export function PreviewStep({
  preview,
  fields,
  onChange,
  invalid,
  error,
  nameTaken,
}: {
  preview: SkillImportPreview;
  fields: ImportFields;
  onChange: (fields: ImportFields) => void;
  invalid: boolean;
  error?: string;
  /** `error` says the name is in use. */
  nameTaken?: boolean;
}) {
  const t = useTranslations("skills");
  const invalidId = React.useId();
  const errorId = React.useId();
  const badName = !isValidName(fields.name);
  const badDescription = !isValidDescription(fields.description);
  const nameErrors = [invalid && badName && invalidId, nameTaken && errorId].filter(Boolean).join(" ");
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
          aria-invalid={badName || nameTaken || undefined}
          aria-describedby={nameErrors || undefined}
          maxLength={SKILL_LIMITS.name}
          mono
        />
      </FormField>
      <FormField label={t("config.description")} hint={t("config.descriptionHint")}>
        <TextInput
          value={fields.description}
          onChange={(description) => onChange({ ...fields, description })}
          aria-label={t("config.description")}
          aria-invalid={badDescription || undefined}
          aria-describedby={invalid && badDescription ? invalidId : undefined}
          maxLength={SKILL_LIMITS.description}
        />
      </FormField>
      <FormField label={t("config.type")}>
        <SelectInput
          value={fields.type}
          onChange={(type) => onChange({ ...fields, type: type as SkillType })}
          options={skillTypeOptions(t)}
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
        <div id={invalidId} role="alert" style={s.error}>
          {t("import.invalid")}
        </div>
      )}
      {error && (
        <div id={errorId} role="alert" style={s.error}>
          {error}
        </div>
      )}
    </div>
  );
}
