/* CreateSkillModal — "Create skill from conventions": prefilled from the
   accepted candidates (name, description, type, enabled, markdown body), all
   editable; saves through the regular POST /skills as an extracted convention. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, Icon, Modal, SelectInput, TextInput, Toggle } from "@devdigest/ui";
import type { ConventionCandidate, SkillType } from "@devdigest/shared";
import { BodyEditor } from "@/components/skill-body-editor";
import { useCreateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { SKILL_TYPES, validateForm, type SkillFormState } from "@/lib/skills";
import { buildSkillDraft } from "./helpers";
import { BODY_HEIGHT, MODAL_WIDTH } from "./constants";
import { s } from "./styles";

export function CreateSkillModal({
  repoName,
  accepted,
  onClose,
}: {
  repoName: string;
  accepted: ConventionCandidate[];
  onClose: () => void;
}) {
  const t = useTranslations("conventions");
  const tSkills = useTranslations("skills");
  const toast = useToast();
  const create = useCreateSkill();

  // Built once when the modal opens; later edits belong to the user.
  const [form, setForm] = React.useState<SkillFormState>(() =>
    buildSkillDraft(repoName, accepted, {
      description: (count, repo) => t("draft.description", { count, repo }),
      intro: (repo) => t("draft.intro", { repo }),
      detectedIn: (path) => t("draft.detectedIn", { path }),
    }),
  );
  const [problem, setProblem] = React.useState<string | null>(null);
  const [nameTaken, setNameTaken] = React.useState(false);

  const set = <K extends keyof SkillFormState>(key: K, value: SkillFormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (key === "name") setNameTaken(false);
    setProblem(null);
  };

  const submit = () => {
    const p = validateForm(form);
    if (p) {
      setProblem(tSkills(`config.${p}`));
      return;
    }
    create.mutate(
      { ...form, source: "extracted" },
      {
        onSuccess: (skill) => {
          toast.success(t("modal.createdToast", { name: skill.name }));
          onClose();
        },
        onError: (e) => {
          if (e instanceof ApiError && e.status === 409) setNameTaken(true);
          else toast.error(e instanceof Error ? e.message : String(e));
        },
      },
    );
  };

  const typeOptions = SKILL_TYPES.map((v) => ({ value: v, label: v }));

  return (
    <Modal
      width={MODAL_WIDTH}
      title={t("modal.title")}
      subtitle={<span className="mono">{form.name || "—"}</span>}
      onClose={create.isPending ? undefined : onClose}
      footer={
        <div style={s.footer}>
          <span style={s.savedHint}>
            <Icon.GitCommit size={14} />
            {t("modal.savedHint")}
          </span>
          <Button kind="secondary" onClick={onClose} disabled={create.isPending}>
            {t("modal.cancel")}
          </Button>
          <Button kind="primary" icon="Sparkles" onClick={submit} disabled={create.isPending}>
            {create.isPending ? t("modal.creating") : t("modal.create")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <div style={s.banner}>
          <Icon.Wrench size={15} style={s.bannerIcon} />
          <span>
            {t.rich("modal.banner", {
              count: accepted.length,
              repo: repoName,
              b: (chunks) => <b style={s.bannerStrong}>{chunks}</b>,
              hl: (chunks) => (
                <span className="mono" style={s.bannerRepo}>
                  {chunks}
                </span>
              ),
            })}
          </span>
        </div>

        <FormField label={t("modal.name")} required>
          <TextInput value={form.name} onChange={(v) => set("name", v)} mono />
          {nameTaken && <div style={s.fieldError}>{tSkills("config.nameTaken")}</div>}
        </FormField>
        <FormField label={t("modal.description")}>
          <TextInput value={form.description} onChange={(v) => set("description", v)} />
        </FormField>
        <div style={s.row}>
          <div style={s.col}>
            <FormField label={t("modal.type")}>
              <SelectInput
                value={form.type}
                onChange={(v) => set("type", v as SkillType)}
                options={typeOptions}
                mono
              />
            </FormField>
          </div>
          <div style={s.col}>
            <FormField label={t("modal.enabled")} hint={t("modal.enabledHint")}>
              <Toggle on={form.enabled} onChange={(v) => set("enabled", v)} />
            </FormField>
          </div>
        </div>
        <FormField label={t("modal.body")} required>
          <BodyEditor
            fileName={`${form.name || "skill"}.md`}
            value={form.body}
            onChange={(v) => set("body", v)}
            dirty
            height={BODY_HEIGHT}
          />
        </FormField>
        {problem && <div style={s.fieldError}>{problem}</div>}
      </div>
    </Modal>
  );
}
