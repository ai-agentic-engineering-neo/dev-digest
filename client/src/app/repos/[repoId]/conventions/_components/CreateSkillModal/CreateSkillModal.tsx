/* CreateSkillModal — prefilled from /conventions/skill-draft. Name + description
   required; disabled Create until both are non-empty. Submits to POST skill. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, Modal, Skeleton, TextInput, Textarea } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { useConventionSkillDraft, useCreateConventionSkill } from "@/lib/hooks";
import { useToast } from "@/lib/toast";

export function CreateSkillModal({
  repoId,
  onClose,
}: {
  repoId: string;
  onClose: () => void;
}) {
  const t = useTranslations("conventions");
  const toast = useToast();
  const { data: draft, isLoading } = useConventionSkillDraft(repoId);
  const create = useCreateConventionSkill(repoId);

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [body, setBody] = React.useState("");
  const [initialized, setInitialized] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!draft || initialized) return;
    setName(draft.name);
    setDescription(draft.description);
    setBody(draft.body);
    setInitialized(true);
  }, [draft, initialized]);

  const canSubmit = name.trim().length > 0 && description.trim().length > 0 && !create.isPending;

  const submit = React.useCallback(async () => {
    setError(null);
    try {
      const skill = await create.mutateAsync({ name: name.trim(), description: description.trim(), body });
      toast.success(t("modal.created", { name: skill.name }));
      onClose();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : t("page.extractionFailed");
      setError(msg);
      toast.error(msg);
    }
  }, [create, name, description, body, toast, t, onClose]);

  return (
    <Modal
      title={t("modal.title")}
      onClose={create.isPending ? undefined : onClose}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button kind="ghost" onClick={onClose} disabled={create.isPending}>
            {t("modal.cancel")}
          </Button>
          <Button
            kind="primary"
            onClick={submit}
            disabled={!canSubmit}
            loading={create.isPending}
          >
            {t("modal.create")}
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "20px 24px" }}>
        {isLoading ? (
          <>
            <Skeleton height={40} />
            <Skeleton height={60} />
            <Skeleton height={200} />
          </>
        ) : (
          <>
            <FormField
              label={t("modal.name")}
              required
              hint={!name.trim() ? (
                <span style={{ color: "var(--crit)" }}>{t("modal.nameRequired")}</span>
              ) : undefined}
            >
              <TextInput value={name} onChange={setName} placeholder="repo-conventions" />
            </FormField>
            <FormField
              label={t("modal.description")}
              required
              hint={!description.trim() ? (
                <span style={{ color: "var(--crit)" }}>{t("modal.descriptionRequired")}</span>
              ) : undefined}
            >
              <Textarea value={description} onChange={setDescription} rows={2} />
            </FormField>
            <FormField label={t("modal.body")}>
              <Textarea value={body} onChange={setBody} rows={12} mono />
            </FormField>
            {error && (
              <div style={{ color: "var(--crit)", fontSize: 13 }}>{error}</div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
