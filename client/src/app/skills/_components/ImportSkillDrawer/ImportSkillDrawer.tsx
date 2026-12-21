/* ImportSkillDrawer — import a skill from a .md file or a .zip with SKILL.md.
   Pick a file → the server extracts the skill (saves nothing) → the user reads
   and edits the preview → "Import skill" saves it, disabled. Scripts and other
   archive entries are listed as skipped; they are never run or stored.
   The drawer owns the step, the values and the requests; ImportFilePicker and
   ImportPreview render the two steps. */
"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Drawer } from "@devdigest/ui";
import type { SkillImportPreview } from "@devdigest/shared";
import { SKILL_IMPORT_MAX_BYTES } from "@/domains/skills/constants";
import { useCreateSkill, usePreviewSkillImport } from "@/domains/skills/mutations";
import { skillFormSchema, type SkillFormValues } from "@/domains/skills/schemas";
import { encodeBase64, getSkillFormErrorKeys, hasImportableExtension } from "@/domains/skills/utils";
import { useToast } from "@/lib/toast";
import { ImportFilePicker } from "./_components/ImportFilePicker";
import { ImportPreview } from "./_components/ImportPreview";

interface IImportedFile {
  filename: string;
  preview: SkillImportPreview;
}

interface IImportSkillDrawerProps {
  onClose: () => void;
}

/** Reads a picked file's bytes (FileReader, so it also works where Blob.arrayBuffer is missing). */
function readFileBytes(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (reader.result === null || typeof reader.result === "string") {
        reject(new Error("Unexpected file reader result"));

        return;
      }

      resolve(reader.result);
    };
    reader.onerror = () => {
      reject(reader.error);
    };
    reader.readAsArrayBuffer(file);
  });
}

export function ImportSkillDrawer({ onClose }: IImportSkillDrawerProps) {
  const t = useTranslations("skills");
  const router = useRouter();
  const toast = useToast();
  const previewImport = usePreviewSkillImport();
  const createSkill = useCreateSkill();
  const [importedFile, setImportedFile] = useState<IImportedFile | null>(null);
  const [values, setValues] = useState<SkillFormValues | null>(null);
  const [pickErrorKey, setPickErrorKey] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const errorKeys = isSubmitted && values ? getSkillFormErrorKeys(values) : {};
  const serverError = previewImport.error instanceof Error ? previewImport.error.message : null;
  const isBusy = isReading || previewImport.isPending;

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    setPickErrorKey(null);
    previewImport.reset();

    if (!hasImportableExtension(file.name)) {
      setPickErrorKey("import.errors.wrongType");

      return;
    }

    if (file.size > SKILL_IMPORT_MAX_BYTES) {
      setPickErrorKey("import.errors.tooLarge");

      return;
    }

    setIsReading(true);
    let contentBase64: string;

    try {
      contentBase64 = encodeBase64(await readFileBytes(file));
    } catch {
      setPickErrorKey("import.errors.readFailed");

      return;
    } finally {
      setIsReading(false);
    }

    previewImport.mutate(
      { filename: file.name, content_base64: contentBase64 },
      {
        onSuccess: (preview) => {
          setImportedFile({ filename: file.name, preview });
          setValues({ name: preview.name, description: preview.description, type: preview.type, body: preview.body });
          setIsSubmitted(false);
        },
      },
    );
  };

  const handleChange = (patch: Partial<SkillFormValues>) => {
    setValues((currentValues) => {
      if (!currentValues) {
        return currentValues;
      }

      return { ...currentValues, ...patch };
    });
  };

  const handleBack = () => {
    setImportedFile(null);
    setValues(null);
    setPickErrorKey(null);
    previewImport.reset();
  };

  const handleConfirm = () => {
    setIsSubmitted(true);
    const result = skillFormSchema.safeParse(values);

    if (!result.success) {
      return;
    }

    createSkill.mutate(
      { ...result.data, source: "imported_file", enabled: false },
      {
        onSuccess: (skill) => {
          toast.success(t("import.importedToast", { name: skill.name }));
          onClose();
          router.push(`/skills/${skill.id}?tab=preview`);
        },
      },
    );
  };

  const pickFooter = (
    <div className="flex justify-end">
      <Button kind="ghost" onClick={onClose}>
        {t("import.cancel")}
      </Button>
    </div>
  );

  const previewFooter = (
    <div className="flex items-center gap-2.5">
      <Button kind="ghost" icon="ChevronLeft" onClick={handleBack} disabled={createSkill.isPending}>
        {t("import.back")}
      </Button>
      <div className="ml-auto flex gap-2.5">
        <Button kind="ghost" onClick={onClose}>
          {t("import.cancel")}
        </Button>
        <Button kind="primary" icon="Upload" onClick={handleConfirm} disabled={createSkill.isPending}>
          {createSkill.isPending ? t("import.importing") : t("import.confirm")}
        </Button>
      </div>
    </div>
  );

  return (
    <Drawer
      width={760}
      title={t("import.title")}
      subtitle={t("import.subtitle")}
      onClose={onClose}
      footer={importedFile ? previewFooter : pickFooter}
    >
      {importedFile && values ? (
        <ImportPreview
          filename={importedFile.filename}
          values={values}
          errorKeys={errorKeys}
          skippedFiles={importedFile.preview.skipped_files}
          warnings={importedFile.preview.warnings}
          onChange={handleChange}
        />
      ) : (
        <ImportFilePicker
          isBusy={isBusy}
          pickErrorKey={pickErrorKey}
          serverError={serverError}
          onFileChange={handleFileChange}
        />
      )}
    </Drawer>
  );
}
