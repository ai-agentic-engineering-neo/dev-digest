/* CreateConventionSkillModal — loads the server-built draft from the accepted conventions,
   lets the user edit name / description / body, and saves it as a `convention` skill.
   Saved disabled by default: the text comes from repository code through a model. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, Modal, Skeleton, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SkillFormFields } from "@/components/skills/SkillFormFields";
import { isDraftValid, type SkillDraft } from "@/components/skills/SkillFormFields/helpers";
import { useConventionSkillDraft, useCreateConventionSkill } from "@/lib/hooks/conventions";
import { useToast } from "@/lib/toast";
import { BODY_ROWS, MODAL_WIDTH } from "./constants";
import { toCreateInput, toSkillDraft } from "./helpers";
import { s } from "./styles";

const SKILLS_HREF = "/skills";

export function CreateConventionSkillModal({
  repoId,
  onClose,
  onCreated,
}: {
  repoId: string;
  onClose: () => void;
  onCreated?: (skill: Skill) => void;
}) {
  const t = useTranslations("conventions");
  const toast = useToast();
  const draftQuery = useConventionSkillDraft(repoId, true);
  const create = useCreateConventionSkill(repoId);
  const [draft, setDraft] = React.useState<SkillDraft | null>(null);
  const [enabled, setEnabled] = React.useState(false);

  // Seed the form once from the loaded draft (state derived during render, no effect).
  if (draftQuery.data && draft === null) setDraft(toSkillDraft(draftQuery.data));

  const save = async () => {
    if (!draft) return;
    try {
      const skill = await create.mutateAsync(toCreateInput(draft, enabled));
      toast.success(t("modal.created", { name: skill.name }), { label: t("modal.openSkills"), href: SKILLS_HREF });
      onCreated?.(skill);
      onClose();
    } catch {
      // Shown inline below (and by the global mutation error toast).
    }
  };

  const error = draftQuery.error?.message ?? create.error?.message ?? null;
  const canSave = !!draft && isDraftValid(draft) && !create.isPending;

  return (
    <Modal
      width={MODAL_WIDTH}
      title={t("modal.title")}
      subtitle={t("modal.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("modal.cancel")}
          </Button>
          <Button kind="primary" icon="Check" onClick={save} disabled={!canSave}>
            {create.isPending ? t("modal.creating") : t("modal.create")}
          </Button>
        </div>
      }
    >
      <div style={s.body} data-testid="convention-skill-modal">
        {error && (
          <div role="alert" style={s.error}>
            {error}
          </div>
        )}
        {draftQuery.isLoading && (
          <div style={s.loading}>
            <span role="status" style={s.status}>
              {t("modal.loading")}
            </span>
            <Skeleton height={36} />
            <Skeleton height={36} />
            <Skeleton height={160} />
          </div>
        )}
        {draft && (
          <>
            <SkillFormFields
              value={draft}
              onChange={setDraft}
              bodyHint={t("modal.bodyHint")}
              bodyRows={BODY_ROWS}
              hideType
            />
            <FormField label={t("modal.enabled")} hint={t("modal.enabledHint")}>
              <div style={s.toggleRow}>
                <Toggle on={enabled} onChange={setEnabled} label={t("modal.enabled")} />
              </div>
            </FormField>
          </>
        )}
      </div>
    </Modal>
  );
}
