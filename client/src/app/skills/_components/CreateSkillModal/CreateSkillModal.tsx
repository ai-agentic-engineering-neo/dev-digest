/* CreateSkillModal — create a skill by hand: name, directive description, type
   and Markdown body. On success it opens the new skill's editor. */
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { DEFAULT_SKILL_TYPE } from "@/domains/skills/constants";
import { useCreateSkill } from "@/domains/skills/mutations";
import { skillFormSchema, type SkillFormValues } from "@/domains/skills/schemas";
import { getSkillFormErrorKeys } from "@/domains/skills/utils";
import { SkillFormFields } from "../SkillFormFields";

const EMPTY_VALUES: SkillFormValues = { name: "", description: "", type: DEFAULT_SKILL_TYPE, body: "" };

interface ICreateSkillModalProps {
  onClose: () => void;
}

export function CreateSkillModal({ onClose }: ICreateSkillModalProps) {
  const t = useTranslations("skills");
  const router = useRouter();
  const createSkill = useCreateSkill();
  const [values, setValues] = useState<SkillFormValues>(EMPTY_VALUES);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const errorKeys = isSubmitted ? getSkillFormErrorKeys(values) : {};

  const handleChange = (patch: Partial<SkillFormValues>) => {
    setValues((currentValues) => {
      return { ...currentValues, ...patch };
    });
  };

  const handleSubmit = () => {
    setIsSubmitted(true);
    const result = skillFormSchema.safeParse(values);

    if (!result.success) {
      return;
    }

    createSkill.mutate(
      { ...result.data, source: "manual" },
      {
        onSuccess: (skill) => {
          onClose();
          router.push(`/skills/${skill.id}?tab=config`);
        },
      },
    );
  };

  return (
    <Modal
      width={680}
      title={t("create.title")}
      subtitle={t("create.subtitle")}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2.5">
          <Button kind="ghost" onClick={onClose}>
            {t("create.cancel")}
          </Button>
          <Button kind="primary" icon="Plus" onClick={handleSubmit} disabled={createSkill.isPending}>
            {createSkill.isPending ? t("create.creating") : t("create.create")}
          </Button>
        </div>
      }
    >
      <div className="p-6">
        <SkillFormFields
          values={values}
          errorKeys={errorKeys}
          onChange={handleChange}
          isBodyUnsaved={values.body.length > 0}
          bodyHeight={300}
        />
      </div>
    </Modal>
  );
}
