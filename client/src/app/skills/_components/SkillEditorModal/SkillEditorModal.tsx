"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useCreateSkill, useUpdateSkill, type SkillInput } from "../../../../lib/hooks/skills";
import { SkillForm } from "../SkillForm";
import { isValidSkill } from "../SkillForm/helpers";

/** Create a skill, or edit `skill` when given. */
export function SkillEditorModal({
  skill,
  onClose,
  onSaved,
}: {
  skill?: Skill;
  onClose: () => void;
  onSaved: (skill: Skill) => void;
}) {
  const t = useTranslations("skills");
  const create = useCreateSkill();
  const update = useUpdateSkill();
  const [draft, setDraft] = React.useState<SkillInput>({
    name: skill?.name ?? "",
    description: skill?.description ?? "",
    type: skill?.type ?? "rubric",
    body: skill?.body ?? "",
  });
  const pending = create.isPending || update.isPending;

  // `mutate` (not mutateAsync): a failure is toasted globally and the modal stays open.
  const submit = () =>
    skill
      ? update.mutate({ id: skill.id, patch: draft }, { onSuccess: onSaved })
      : create.mutate({ ...draft, source: "manual" }, { onSuccess: onSaved });

  return (
    <Modal
      width={680}
      title={t(skill ? "editor.editTitle" : "editor.createTitle")}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {t("editor.cancel")}
          </Button>
          <Button kind="primary" onClick={submit} loading={pending} disabled={!isValidSkill(draft)}>
            {t(skill ? "editor.save" : "editor.create")}
          </Button>
        </div>
      }
    >
      <div style={{ padding: 24 }}>
        <SkillForm value={draft} onChange={setDraft} />
      </div>
    </Modal>
  );
}
