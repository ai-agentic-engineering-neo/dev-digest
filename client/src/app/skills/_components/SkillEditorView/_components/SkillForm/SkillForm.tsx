/* SkillForm — the skill draft: name, directive description, type, enabled,
   markdown body (edit / preview). Creates (no `skill`) or saves a minimal patch. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, FormField, SelectInput, TextInput, Textarea, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SKILL_TYPES } from "@/components/skill-type-badge";
import { useCreateSkill, useUpdateSkill } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { notify } from "@/lib/toast";
import { BODY_ROWS } from "../../constants";
import { EMPTY_SKILL_FORM, bumpsVersion, formFromSkill, skillPatch, validateSkillForm } from "../../helpers";
import type { SkillFormValues } from "../../types";

export function SkillForm({ skill }: { skill?: Skill }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const create = useCreateSkill();
  const update = useUpdateSkill();
  const [form, setForm] = React.useState<SkillFormValues>(() => (skill ? formFromSkill(skill) : EMPTY_SKILL_FORM));
  const [error, setError] = React.useState<string | null>(null);

  const set = <K extends keyof SkillFormValues>(key: K, value: SkillFormValues[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const patch = skill ? skillPatch(skill, form) : null;
  const dirty = !skill || Object.keys(patch ?? {}).length > 0;
  const saving = create.isPending || update.isPending;

  const save = async () => {
    const invalid = validateSkillForm(form);
    if (invalid) {
      setError(t(invalid));
      return;
    }
    setError(null);
    try {
      if (!skill) {
        const created = await create.mutateAsync({
          name: form.name.trim(),
          description: form.description.trim(),
          type: form.type,
          body: form.body,
          enabled: form.enabled,
          source: "manual",
        });
        notify.success(t("editor.created", { name: created.name }));
        router.replace(`/skills/${created.id}`);
      } else if (patch && dirty) {
        const saved = await update.mutateAsync({ id: skill.id, patch });
        notify.success(t("editor.saved", { name: saved.name, version: saved.version }));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("editor.saveFailed"));
    }
  };

  const status = !skill
    ? null
    : !dirty
      ? t("editor.noChanges")
      : patch && bumpsVersion(patch)
        ? t("editor.unsavedBump", { next: skill.version + 1 })
        : t("editor.unsaved");

  const saveButton = (
    <Button kind="primary" size="sm" icon="Check" loading={saving} disabled={saving || !dirty} onClick={save}>
      {saving ? t("editor.saving") : skill ? t("editor.save") : t("editor.create")}
    </Button>
  );

  const typeOptions = SKILL_TYPES.map((type) => ({ value: type, label: t(`type.${type}`) }));

  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-5">
      {/* Sticky action bar: Save stays reachable while editing a long body. */}
      <div className="sticky top-0 z-10 -mx-2 flex items-center gap-3 border-b border-border bg-bg-primary px-2 py-3">
        <h2 className="text-base font-bold text-text-primary">
          {skill ? t("editor.configTitle") : t("editor.titleNew")}
        </h2>
        <div className="ml-auto flex items-center gap-3">
          {status && (
            <span className="text-xs text-text-muted" data-testid="skill-save-status">
              {status}
            </span>
          )}
          <label className="flex items-center gap-2 text-sm text-text-secondary">
            {t("editor.enabled")}
            <Toggle on={form.enabled} onChange={(v) => set("enabled", v)} size={14} />
          </label>
          {saveButton}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-crit bg-crit-bg px-3 py-2 text-sm text-crit">
          {error}
        </div>
      )}

      <FormField label={t("editor.name")} hint={t("editor.nameHint")} required>
        <TextInput
          mono
          aria-label={t("editor.name")}
          value={form.name}
          onChange={(v) => set("name", v)}
          placeholder={t("editor.namePlaceholder")}
        />
      </FormField>

      <FormField label={t("editor.description")} hint={t("editor.descriptionHint")} required>
        <Textarea
          rows={3}
          value={form.description}
          onChange={(v) => set("description", v)}
          placeholder={t("editor.descriptionPlaceholder")}
        />
      </FormField>

      <FormField label={t("editor.type")}>
        <SelectInput mono={false} value={form.type} onChange={(v) => set("type", v as SkillFormValues["type"])} options={typeOptions} />
      </FormField>

      <FormField
        label={t("editor.body")}
        hint={
          skill && patch && bumpsVersion(patch)
            ? `${t("editor.bodyHint")} ${t("editor.versionHint", { next: skill.version + 1 })}`
            : t("editor.bodyHint")
        }
        required
      >
        <Textarea
          mono
          rows={BODY_ROWS}
          value={form.body}
          onChange={(v) => set("body", v)}
          placeholder={t("editor.bodyPlaceholder")}
        />
      </FormField>

      <div className="flex items-center justify-end gap-3 pb-6">
        {status && <span className="text-xs text-text-muted">{status}</span>}
        {saveButton}
      </div>
    </div>
  );
}
