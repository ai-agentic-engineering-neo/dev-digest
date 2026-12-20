/* ConfigTab — edit a skill: global Enabled switch (saved at once), name,
   directive description, type and Markdown body (saved with "Save skill"),
   plus the danger zone to delete it. The parent remounts it per skill. */
"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, Modal, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useDeleteSkill, useUpdateSkill } from "@/domains/skills/mutations";
import { skillFormSchema, type SkillFormValues } from "@/domains/skills/schemas";
import {
  getChangedSkillFields,
  getSkillFormErrorKeys,
  isSkillFormValid,
  toSkillFormValues,
} from "@/domains/skills/utils";
import { useInvalidateAgentSkills } from "@/domains/agents/queries";
import { useToast } from "@/lib/toast";
import { SkillFormFields } from "../../../../../_components/SkillFormFields";

interface IConfigTabProps {
  skill: Skill;
}

export function ConfigTab({ skill }: IConfigTabProps) {
  const t = useTranslations("skills");
  const router = useRouter();
  const toast = useToast();
  const invalidateAgentSkills = useInvalidateAgentSkills();
  const saveSkill = useUpdateSkill({ onChanged: invalidateAgentSkills });
  const toggleSkill = useUpdateSkill({ onChanged: invalidateAgentSkills });
  const deleteSkill = useDeleteSkill({ onChanged: invalidateAgentSkills });
  const [values, setValues] = useState<SkillFormValues>(() => {
    return toSkillFormValues(skill);
  });
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const isDirty = Object.keys(getChangedSkillFields(skill, values)).length > 0;
  // Save stays disabled while the form is invalid, so errors show as soon as a field changes.
  const errorKeys = isDirty ? getSkillFormErrorKeys(values) : {};
  const canSave = isDirty && isSkillFormValid(values) && !saveSkill.isPending;

  const handleChange = (patch: Partial<SkillFormValues>) => {
    setValues((currentValues) => {
      return { ...currentValues, ...patch };
    });
  };

  const handleToggleEnabled = (enabled: boolean) => {
    toggleSkill.mutate({ id: skill.id, patch: { enabled } });
  };

  const handleSave = () => {
    const result = skillFormSchema.safeParse(values);

    if (!result.success) {
      return;
    }

    const patch = getChangedSkillFields(skill, result.data);

    if (Object.keys(patch).length === 0) {
      setValues(toSkillFormValues(skill));

      return;
    }

    saveSkill.mutate(
      { id: skill.id, patch },
      {
        onSuccess: (savedSkill) => {
          setValues(toSkillFormValues(savedSkill));
          toast.success(t("config.savedToast", { version: savedSkill.version }));
        },
      },
    );
  };

  const handleCancel = () => {
    setValues(toSkillFormValues(skill));
  };

  const handleOpenDelete = () => {
    setIsDeleteOpen(true);
  };

  const handleCloseDelete = () => {
    setIsDeleteOpen(false);
  };

  const handleConfirmDelete = () => {
    deleteSkill.mutate(skill.id, {
      onSuccess: () => {
        toast.success(t("config.deletedToast"));
        router.push("/skills");
      },
    });
  };

  const renderBold = (chunks: ReactNode) => {
    return <b className="font-semibold text-text-secondary">{chunks}</b>;
  };

  return (
    <div className="max-w-[760px]">
      <div className="mb-5 flex items-center gap-2.5">
        <h2 className="text-base font-bold">{t("config.title")}</h2>
        <Badge color="var(--text-secondary)" icon="GitCommit">
          {t("detail.version", { version: skill.version })}
        </Badge>
        <label className="ml-auto flex items-center gap-2 text-[13px] text-text-secondary">
          {t("config.enabled")}
          <Toggle on={skill.enabled} onChange={handleToggleEnabled} size={16} />
        </label>
      </div>

      <SkillFormFields
        values={values}
        errorKeys={errorKeys}
        onChange={handleChange}
        isBodyUnsaved={values.body !== skill.body}
      />

      <div className="mt-2 flex items-center gap-2">
        <Button kind="primary" icon="Check" onClick={handleSave} disabled={!canSave}>
          {saveSkill.isPending ? t("config.saving") : t("config.save")}
        </Button>
        <Button kind="ghost" onClick={handleCancel} disabled={!isDirty || saveSkill.isPending}>
          {t("config.cancel")}
        </Button>
        <span className="ml-auto text-xs text-text-muted">
          {t.rich("config.nextVersion", { version: skill.version + 1, b: renderBold })}
        </span>
      </div>

      <div className="mt-6 flex items-center gap-3 border-t border-border pt-4">
        <div className="flex-1">
          <div className="text-[13px] font-semibold text-crit">{t("config.dangerTitle")}</div>
          <div className="mt-0.5 text-xs text-text-muted">{t("config.dangerBody")}</div>
        </div>
        <Button kind="danger" size="sm" icon="Trash" onClick={handleOpenDelete}>
          {t("config.delete")}
        </Button>
      </div>

      {isDeleteOpen && (
        <Modal
          width={440}
          title={t("config.deleteConfirmTitle", { name: skill.name })}
          subtitle={t("config.dangerBody")}
          onClose={handleCloseDelete}
          footer={
            <div className="flex justify-end gap-2.5">
              <Button kind="ghost" onClick={handleCloseDelete}>
                {t("config.cancel")}
              </Button>
              <Button kind="danger" icon="Trash" onClick={handleConfirmDelete} disabled={deleteSkill.isPending}>
                {deleteSkill.isPending ? t("config.deleting") : t("config.deleteConfirm")}
              </Button>
            </div>
          }
        />
      )}
    </div>
  );
}
