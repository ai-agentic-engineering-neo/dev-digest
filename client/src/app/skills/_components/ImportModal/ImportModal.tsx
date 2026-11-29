"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { SkillImportPreview } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useImportSkill, useSkillImportPreview } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { isValidSkill } from "@/app/skills/_components/skill-limits";
import { PickStep } from "./_components/PickStep";
import { PreviewStep, type ImportFields } from "./_components/PreviewStep";
import { MODAL_WIDTH } from "./constants";
import { fileProblem, readFileAsBase64, type FileProblem } from "./helpers";
import { s } from "./styles";

interface Review {
  filename: string;
  preview: SkillImportPreview;
  fields: ImportFields;
}

/** Two steps: pick a file → review what would be saved. Nothing is saved before «Save skill». */
export function ImportModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const router = useRouter();
  const preview = useSkillImportPreview();
  const save = useImportSkill();
  const [review, setReview] = React.useState<Review | null>(null);
  const [problem, setProblem] = React.useState<FileProblem | "readFailed" | null>(null);
  const [reading, setReading] = React.useState(false);

  const pick = async (file: File) => {
    preview.reset();
    const found = fileProblem(file);
    setProblem(found);
    if (found) return;
    setReading(true);
    let content: string;
    try {
      content = await readFileAsBase64(file);
    } catch {
      setProblem("readFailed");
      return;
    } finally {
      setReading(false);
    }
    preview.mutate(
      { filename: file.name, content_base64: content },
      {
        onSuccess: (data) => {
          const { name, description, type } = data;
          setReview({ filename: file.name, preview: data, fields: { name, description, type } });
        },
      },
    );
  };

  const input = review && {
    ...review.fields,
    name: review.fields.name.trim(),
    body: review.preview.body,
    filename: review.filename,
  };

  const submit = () => {
    if (!input) return;
    save.mutate(input, {
      onSuccess: (skill) => {
        toast.success(t("import.saved", { name: skill.name }));
        onClose();
        router.push(`/skills/${skill.id}`);
      },
    });
  };

  const back = () => {
    setReview(null);
    preview.reset();
    save.reset();
  };

  return (
    <Modal
      width={MODAL_WIDTH}
      title={t("import.title")}
      subtitle={
        review ? t("import.previewSubtitle", { filename: review.filename }) : t("import.pickSubtitle")
      }
      onClose={onClose}
      footer={
        <div style={s.footer}>
          {review && (
            <Button kind="tertiary" icon="ChevronLeft" onClick={back} disabled={save.isPending}>
              {t("import.back")}
            </Button>
          )}
          <Button kind="ghost" style={s.cancel} onClick={onClose}>
            {t("import.cancel")}
          </Button>
          {input && (
            <Button
              kind="primary"
              icon="Check"
              onClick={submit}
              disabled={save.isPending || !isValidSkill(input)}
            >
              {save.isPending ? t("import.saving") : t("import.save")}
            </Button>
          )}
        </div>
      }
    >
      {review && input ? (
        <PreviewStep
          preview={review.preview}
          fields={review.fields}
          onChange={(fields) => {
            if (save.error) save.reset();
            setReview({ ...review, fields });
          }}
          invalid={!isValidSkill(input)}
          error={save.error?.message}
          nameTaken={save.error instanceof ApiError && save.error.code === "skill_name_taken"}
        />
      ) : (
        <PickStep
          busy={reading || preview.isPending}
          error={problem ? t(`import.${problem}`) : preview.error?.message}
          onPick={(file) => void pick(file)}
        />
      )}
    </Modal>
  );
}
