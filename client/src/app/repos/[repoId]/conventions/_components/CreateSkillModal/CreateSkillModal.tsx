"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, FormField, Modal, Skeleton, TextInput, Toggle } from "@devdigest/ui";
import type { CreateConventionSkillInput } from "@devdigest/shared";
import { SkillBodyEditor } from "@/components/skill-body-editor";
import { useConventionSkillPreview, useCreateConventionSkill } from "@/lib/hooks/conventions";
import { useSkillTokens } from "@/lib/hooks/skills";
import { SKILL_LIMITS, isValidSkill } from "@/lib/skill-limits";
import { useToast } from "@/lib/toast";
import { errorKey } from "../../helpers";
import { s } from "./styles";

/** The skill made from the accepted conventions: prefilled, editable, saved only on «Create skill». */
export function CreateSkillModal({
  repoId,
  repoName,
  onClose,
}: {
  repoId: string;
  repoName: string;
  onClose: () => void;
}) {
  const t = useTranslations("conventions");
  const toast = useToast();
  const router = useRouter();
  const preview = useConventionSkillPreview(repoId);
  const create = useCreateConventionSkill(repoId);
  const [edits, setEdits] = React.useState<Partial<CreateConventionSkillInput>>({});
  const nameErrorId = React.useId();

  const draft = preview.data;
  const values = draft && {
    name: draft.name,
    description: draft.description,
    body: draft.body,
    enabled: false,
    ...edits,
  };
  const tokens = useSkillTokens(values?.body ?? "");
  const valid = !!values && isValidSkill(values) && values.description.trim().length > 0;
  const nameTaken = !!create.error && errorKey(create.error) === "skill_name_taken";

  const edit = (patch: Partial<CreateConventionSkillInput>) => {
    if (create.error) create.reset();
    setEdits((current) => ({ ...current, ...patch }));
  };

  // A request in flight cannot be taken back, so the dialog stays until it is answered.
  const close = () => {
    if (!create.isPending) onClose();
  };

  const submit = () => {
    if (!values) return;
    create.mutate(
      { ...values, name: values.name.trim(), description: values.description.trim() },
      {
        onSuccess: (skill) => {
          toast.success(t("modal.created", { name: skill.name }));
          onClose();
          router.push(`/skills/${skill.id}`);
        },
      },
    );
  };

  return (
    <Modal
      title={t("modal.title")}
      subtitle={draft && t("modal.subtitle", { count: draft.convention_count, repo: repoName })}
      onClose={close}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={close} disabled={create.isPending}>
            {t("modal.cancel")}
          </Button>
          <Button
            kind="primary"
            icon="Sparkles"
            onClick={submit}
            disabled={!valid || create.isPending}
          >
            {create.isPending ? t("modal.saving") : t("modal.submit")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        {values ? (
          <>
            <FormField label={t("modal.name")} required hint={t("modal.nameHint")}>
              <TextInput
                value={values.name}
                onChange={(name) => edit({ name })}
                aria-label={t("modal.name")}
                aria-invalid={nameTaken || undefined}
                aria-describedby={nameTaken ? nameErrorId : undefined}
                maxLength={SKILL_LIMITS.name}
                mono
              />
              {nameTaken && (
                <div id={nameErrorId} role="alert" style={s.error}>
                  {t("errors.skill_name_taken")}
                </div>
              )}
            </FormField>
            <FormField label={t("modal.description")} required>
              <TextInput
                value={values.description}
                onChange={(description) => edit({ description })}
                aria-label={t("modal.description")}
                maxLength={SKILL_LIMITS.description}
              />
            </FormField>
            <FormField label={t("modal.enabled")} hint={t("modal.enabledHint")}>
              <Toggle
                on={values.enabled}
                onChange={(enabled) => edit({ enabled })}
                label={t("modal.enabled")}
              />
            </FormField>
            <FormField label={t("modal.body")}>
              <SkillBodyEditor
                name={values.name}
                value={values.body}
                onChange={(body) => edit({ body })}
                tokens={tokens}
                maxLength={SKILL_LIMITS.body}
              />
            </FormField>
            {create.error && !nameTaken && (
              <div role="alert" style={s.formError}>
                {t(`errors.${errorKey(create.error)}`, { message: create.error.message })}
              </div>
            )}
          </>
        ) : preview.isError ? (
          <ErrorState
            title={t("modal.loadError")}
            body={t(`errors.${errorKey(preview.error)}`, { message: preview.error.message })}
            onRetry={() => void preview.refetch()}
          />
        ) : (
          <div style={s.loading}>
            <Skeleton height={40} />
            <Skeleton height={40} />
            <Skeleton height={200} />
          </div>
        )}
      </div>
    </Modal>
  );
}
