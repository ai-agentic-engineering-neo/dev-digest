/* SkillConfigForm — the skill's Config tab (edit) and the /skills/new form
   (create): name, directive description, type, markdown body (BodyEditor
   with unsaved marker + token count) and the enabled switch. Edit mode adds
   a danger zone for deleting the skill. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, FormField, SelectInput, TextInput, Toggle } from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import { useCreateSkill, useDeleteSkill, useUpdateSkill } from "../../../../lib/hooks/skills";
import { useToast } from "../../../../lib/toast";
import { ApiError } from "../../../../lib/api";
import { SKILL_TYPES } from "../../../../lib/skills";
import { BodyEditor } from "@/components/skill-body-editor";
import { formFromSkill, isDirty, validateForm, type SkillFormState } from "./helpers";
import { s } from "./styles";

export function SkillConfigForm({ skill }: { skill?: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const router = useRouter();
  const create = useCreateSkill();
  const update = useUpdateSkill();
  const del = useDeleteSkill();

  const saved = React.useMemo(() => formFromSkill(skill), [skill]);
  const [form, setForm] = React.useState<SkillFormState>(saved);
  const [problem, setProblem] = React.useState<string | null>(null);
  const [nameTaken, setNameTaken] = React.useState(false);

  // Reset the form when switching skills (not on every refetch of the same one).
  React.useEffect(() => {
    setForm(formFromSkill(skill));
    setProblem(null);
    setNameTaken(false);
  }, [skill?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof SkillFormState>(key: K, value: SkillFormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (key === "name") setNameTaken(false);
    setProblem(null);
  };

  const dirty = isDirty(form, saved);
  const pending = create.isPending || update.isPending;

  const onError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 409) setNameTaken(true);
    else toast.error(e instanceof Error ? e.message : String(e));
  };

  const save = () => {
    const p = validateForm(form);
    if (p) {
      setProblem(t(`config.${p}`));
      return;
    }
    if (!skill) {
      create.mutate(
        { ...form, source: "manual" },
        {
          onSuccess: (data) => {
            toast.success(t("config.createdToast", { name: data.name }));
            router.replace(`/skills/${data.id}`);
          },
          onError,
        },
      );
      return;
    }
    update.mutate(
      { id: skill.id, patch: form },
      {
        onSuccess: (data) => toast.success(t("config.savedToast", { version: data.version })),
        onError,
      },
    );
  };

  const cancel = () => {
    if (!skill) router.push("/skills");
    else setForm(saved);
  };

  const remove = () => {
    if (!skill) return;
    if (!window.confirm(t("config.danger.confirm", { name: skill.name }))) return;
    del.mutate(skill.id, {
      onSuccess: () => {
        toast.success(t("config.danger.deletedToast"));
        router.push("/skills");
      },
    });
  };

  const typeOptions = SKILL_TYPES.map((v) => ({ value: v, label: t(`type.${v}`) }));

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{skill ? t("config.title") : t("config.newTitle")}</h2>
        {skill && <Badge mono>v{skill.version}</Badge>}
        <label style={s.enabledLabel}>
          {t("config.enabled")}
          <Toggle on={form.enabled} onChange={(v) => set("enabled", v)} size={16} />
        </label>
      </div>

      <FormField label={t("config.name")} required hint={t("config.nameHint")}>
        <TextInput value={form.name} onChange={(v) => set("name", v)} mono placeholder="uncovered-branches" />
        {nameTaken && <div style={s.fieldError}>{t("config.nameTaken")}</div>}
      </FormField>
      <FormField label={t("config.description")} required hint={t("config.descriptionHint")}>
        <TextInput
          value={form.description}
          onChange={(v) => set("description", v)}
          placeholder={t("config.descriptionPlaceholder")}
        />
      </FormField>
      <FormField label={t("config.type")}>
        <SelectInput value={form.type} onChange={(v) => set("type", v as SkillType)} options={typeOptions} mono />
      </FormField>
      <FormField label={t("config.body")} required>
        <BodyEditor
          fileName={`${form.name || "skill"}.md`}
          value={form.body}
          onChange={(v) => set("body", v)}
          dirty={dirty}
          placeholder={t("config.bodyPlaceholder")}
        />
      </FormField>

      {problem && <div style={s.fieldError}>{problem}</div>}
      <div style={s.actions}>
        <Button kind="primary" icon="Check" onClick={save} disabled={pending || (!!skill && !dirty)}>
          {pending ? t("config.saving") : skill ? t("config.save") : t("config.create")}
        </Button>
        <Button kind="secondary" onClick={cancel} disabled={pending}>
          {t("config.cancel")}
        </Button>
      </div>

      {skill && (
        <div style={s.danger}>
          <div style={s.dangerText}>
            <div style={s.dangerTitle}>{t("config.danger.title")}</div>
            <div style={s.dangerBody}>{t("config.danger.body")}</div>
          </div>
          <Button kind="danger" icon="Trash" onClick={remove} disabled={del.isPending}>
            {t("config.danger.delete")}
          </Button>
        </div>
      )}
    </div>
  );
}
