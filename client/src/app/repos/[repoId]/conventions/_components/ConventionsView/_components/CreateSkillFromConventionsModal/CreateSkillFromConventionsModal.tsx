/* CreateSkillFromConventionsModal — merges the accepted conventions into one
   skill (type=convention, source=extracted) via the existing SkillFormFields +
   useCreateSkill(). Spec: client/specs/2026-11-28-conventions-ui.md
   § CreateSkillFromConventionsModal/. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal, Toggle } from "@devdigest/ui";
import type { ConventionCandidate } from "@devdigest/shared";
import { SkillFormFields, type SkillFormValues } from "@/app/skills/_components/SkillFormFields";
import { SKILL_NAME_RE } from "@/app/skills/constants";
import { useCreateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { buildSkillDraft } from "../../helpers";
import { s } from "./styles";

export function CreateSkillFromConventionsModal({
  repoName,
  accepted,
  onClose,
}: {
  repoName: string;
  accepted: ConventionCandidate[];
  onClose: () => void;
}) {
  const t = useTranslations("conventions");
  const toast = useToast();
  const create = useCreateSkill();

  const { draft, evidence_files } = React.useMemo(
    () => buildSkillDraft(repoName, accepted),
    [repoName, accepted],
  );
  const [values, setValues] = React.useState<SkillFormValues>(draft);
  const [enabled, setEnabled] = React.useState(true);
  const [inlineError, setInlineError] = React.useState<string | null>(null);

  const dirty =
    values.name !== draft.name ||
    values.description !== draft.description ||
    values.type !== draft.type ||
    values.body !== draft.body;
  const valid = SKILL_NAME_RE.test(values.name) && values.body.trim() !== "";

  const submit = () => {
    setInlineError(null);
    create.mutate(
      { ...values, enabled, source: "extracted", evidence_files },
      {
        onSuccess: (sk) => {
          toast.success(t("modal.created"), { label: t("modal.viewSkill"), href: `/skills/${sk.id}` });
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 409) {
            setInlineError(err.message);
          }
        },
      },
    );
  };

  return (
    <Modal
      width={680}
      title={t("modal.title")}
      subtitle={values.name}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <span style={s.footerNote}>{t("modal.footerNote")}</span>
          <div style={s.footerActions}>
            <Button kind="secondary" onClick={onClose}>
              {t("modal.cancel")}
            </Button>
            <Button
              kind="primary"
              icon="Check"
              onClick={submit}
              disabled={!valid || create.isPending}
              loading={create.isPending}
            >
              {create.isPending ? t("modal.creating") : t("modal.create")}
            </Button>
          </div>
        </div>
      }
    >
      <div style={s.body}>
        <div style={s.banner}>{t("modal.banner", { count: accepted.length, repo: repoName })}</div>

        <SkillFormFields values={values} onChange={(p) => setValues((v) => ({ ...v, ...p }))} unsaved={dirty} />

        <div style={s.enabledRow}>
          <label style={s.enabledLabel}>
            {t("modal.enabled")}
            <Toggle on={enabled} onChange={setEnabled} size={16} />
          </label>
        </div>
        <div style={s.hint}>{t("modal.enabledHint")}</div>

        {inlineError && (
          <div role="alert" style={s.error}>
            {inlineError}
          </div>
        )}
      </div>
    </Modal>
  );
}
