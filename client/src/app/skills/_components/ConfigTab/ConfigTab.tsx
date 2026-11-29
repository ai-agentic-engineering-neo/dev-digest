"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, FormField, SelectInput, TextInput, Toggle } from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import { useSkillTokens } from "@/lib/hooks/skills";
import { SKILL_LIMITS } from "@/app/skills/_components/skill-limits";
import { skillTypeOptions } from "@/app/skills/_components/skill-type-options";
import { DeleteSkillSection } from "./_components/DeleteSkillSection";
import { SkillBodyEditor } from "./_components/SkillBodyEditor";
import { useSkillForm } from "./hooks/useSkillForm";
import { s } from "./styles";

/** The skill form: edits `skill`, or creates one when it is omitted. */
export function ConfigTab({ skill }: { skill?: Skill }) {
  const t = useTranslations("skills");
  const nameErrorId = React.useId();
  const {
    values,
    note,
    dirty,
    bodyChanged,
    saving,
    canSave,
    savingSnapshots,
    nameTaken,
    edit,
    save,
    cancel,
  } = useSkillForm(skill);
  const tokens = useSkillTokens(values.body);

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{skill ? t("config.title") : t("config.newTitle")}</h2>
        {skill && <Badge icon="GitCommit">{t("preview.version", { version: skill.version })}</Badge>}
        <label style={s.enabledLabel}>
          {t("config.enabled")}
          <Toggle on={values.enabled} onChange={(enabled) => edit({ enabled })} size={16} />
        </label>
      </div>
      <FormField label={t("config.name")} required>
        <TextInput
          value={values.name}
          onChange={(name) => edit({ name })}
          placeholder={t("config.namePlaceholder")}
          aria-label={t("config.name")}
          aria-invalid={nameTaken || undefined}
          aria-describedby={nameTaken ? nameErrorId : undefined}
          maxLength={SKILL_LIMITS.name}
          mono
        />
        {nameTaken && (
          <div id={nameErrorId} role="alert" style={s.error}>
            {t("config.nameTaken")}
          </div>
        )}
      </FormField>
      <FormField label={t("config.description")} hint={t("config.descriptionHint")}>
        <TextInput
          value={values.description}
          onChange={(description) => edit({ description })}
          placeholder={t("config.descriptionPlaceholder")}
          aria-label={t("config.description")}
          maxLength={SKILL_LIMITS.description}
        />
      </FormField>
      <FormField label={t("config.type")}>
        <SelectInput
          value={values.type}
          onChange={(type) => edit({ type: type as SkillType })}
          options={skillTypeOptions(t)}
        />
      </FormField>
      <FormField label={t("config.body")} required hint={t("config.bodyHint")}>
        <SkillBodyEditor
          name={values.name}
          value={values.body}
          onChange={(body) => edit({ body })}
          unsaved={bodyChanged}
          tokens={tokens}
          maxLength={SKILL_LIMITS.body}
        />
      </FormField>
      {skill && bodyChanged && (
        <FormField label={t("config.note")} hint={t("config.noteHint")}>
          <TextInput
            value={note}
            onChange={(next) => edit({ note: next })}
            placeholder={t("config.notePlaceholder")}
            aria-label={t("config.note")}
            maxLength={SKILL_LIMITS.note}
          />
        </FormField>
      )}
      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={!canSave}>
          {saving ? t("config.saving") : t("config.save")}
        </Button>
        <Button kind="ghost" onClick={cancel} disabled={saving || (!!skill && !dirty)}>
          {t("config.cancel")}
        </Button>
        {skill && savingSnapshots && (
          <span style={s.snapshot}>
            {t.rich("config.snapshotNote", {
              next: skill.version + 1,
              version: (chunks) => <b style={s.snapshotVersion}>{chunks}</b>,
            })}
          </span>
        )}
      </div>
      {skill && <DeleteSkillSection skill={skill} />}
    </div>
  );
}
