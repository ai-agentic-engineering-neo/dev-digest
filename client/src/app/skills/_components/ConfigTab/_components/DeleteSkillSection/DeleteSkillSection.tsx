"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useDeleteSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { ConfirmDialog } from "@/app/skills/_components/ConfirmDialog";
import { discardDraft } from "@/app/skills/_components/skill-draft";
import { s } from "./styles";

/** The delete row of the skill form, with its confirmation. */
export function DeleteSkillSection({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const router = useRouter();
  const del = useDeleteSkill();
  const [confirming, setConfirming] = React.useState(false);

  const remove = () =>
    del.mutate(skill.id, {
      onSuccess: () => {
        discardDraft(skill.id);
        toast.success(t("config.deleted"));
        router.push("/skills");
      },
    });

  return (
    <>
      <div style={s.danger}>
        <div style={s.text}>
          <div style={s.title}>{t("config.delete")}</div>
          <div style={s.hint}>{t("config.deleteHint")}</div>
        </div>
        <Button
          kind="danger"
          size="sm"
          icon="Trash"
          aria-label={t("config.delete")}
          onClick={() => setConfirming(true)}
        >
          {t("config.deleteAction")}
        </Button>
      </div>
      {confirming && (
        <ConfirmDialog
          danger
          title={t("config.deleteTitle")}
          body={t("config.deleteBody", { name: skill.name })}
          confirmLabel={t("config.deleteConfirm")}
          cancelLabel={t("config.cancel")}
          pending={del.isPending}
          onConfirm={remove}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
}
