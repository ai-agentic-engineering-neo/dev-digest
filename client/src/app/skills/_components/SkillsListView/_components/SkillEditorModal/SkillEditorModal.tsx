/* SkillEditorModal — create a skill, or edit one (a changed body makes a new version). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useCreateSkill, useUpdateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { SkillFormFields } from "@/components/skills/SkillFormFields";
import { EMPTY_DRAFT, cleanDraft, isDraftValid, toDraft, type SkillDraft } from "@/components/skills/SkillFormFields/helpers";
import { MODAL_WIDTH } from "./constants";
import { s } from "./styles";

export function SkillEditorModal({
  skill,
  onClose,
  onSaved,
}: {
  /** The skill to edit; omitted → create. */
  skill?: Skill;
  onClose: () => void;
  onSaved?: (skill: Skill) => void;
}) {
  const t = useTranslations("skills");
  const toast = useToast();
  const create = useCreateSkill();
  const update = useUpdateSkill();
  const [draft, setDraft] = React.useState<SkillDraft>(() => (skill ? toDraft(skill) : EMPTY_DRAFT));
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  const submit = async () => {
    const body = cleanDraft(draft);
    try {
      const saved = skill
        ? await update.mutateAsync({ id: skill.id, patch: body })
        : await create.mutateAsync({ ...body, source: "manual" });
      toast.success(
        skill ? t("editor.saved", { version: saved.version }) : t("editor.created", { name: saved.name }),
      );
      onSaved?.(saved);
      onClose();
    } catch {
      // Shown inline below (and by the global mutation error toast).
    }
  };

  return (
    <Modal
      width={MODAL_WIDTH}
      title={skill ? t("editor.editTitle") : t("editor.createTitle")}
      subtitle={t("editor.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          {error && (
            <span role="alert" style={s.error}>
              {error.message}
            </span>
          )}
          <Button kind="ghost" onClick={onClose}>
            {t("editor.cancel")}
          </Button>
          <Button kind="primary" icon="Check" onClick={submit} disabled={pending || !isDraftValid(draft)}>
            {pending ? t("editor.saving") : skill ? t("editor.save") : t("editor.create")}
          </Button>
        </div>
      }
    >
      <div style={s.body} data-testid="skill-editor">
        <SkillFormFields
          value={draft}
          onChange={setDraft}
          bodyHint={skill ? t("editor.bodyHintEdit") : t("editor.bodyHintCreate")}
        />
      </div>
    </Modal>
  );
}
