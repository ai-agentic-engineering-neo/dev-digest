/* ImportFilePicker — the import drawer's first step: the file input, a
   "reading" hint while the file is read and previewed, and why a file was
   refused (checked here, or by the server). */
"use client";

import type { ChangeEvent } from "react";
import { useTranslations } from "next-intl";
import { FormField } from "@devdigest/ui";
import { SKILL_IMPORT_EXTENSIONS } from "@/domains/skills/constants";

interface IImportFilePickerProps {
  /** True while the file is read or the server previews it. */
  isBusy: boolean;
  /** Message key (`skills` namespace) of a check that failed before uploading. */
  pickErrorKey: string | null;
  /** The server's message when it couldn't preview the file. */
  serverError: string | null;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

export function ImportFilePicker({ isBusy, pickErrorKey, serverError, onFileChange }: IImportFilePickerProps) {
  const t = useTranslations("skills");

  return (
    <FormField label={t("import.pickLabel")} hint={t("import.pickHint")}>
      <input
        type="file"
        accept={SKILL_IMPORT_EXTENSIONS.join(",")}
        aria-label={t("import.pickLabel")}
        onChange={onFileChange}
        disabled={isBusy}
        className="block w-full cursor-pointer text-sm text-text-secondary file:mr-3 file:cursor-pointer file:rounded-md file:border file:border-solid file:border-border-strong file:bg-bg-elevated file:px-3 file:py-1.5 file:text-sm file:text-text-primary"
      />
      {isBusy && <p className="mt-2 text-xs text-text-muted">{t("import.reading")}</p>}
      {pickErrorKey && (
        <p role="alert" className="mt-2 text-xs text-crit">
          {t(pickErrorKey)}
        </p>
      )}
      {serverError && (
        <p role="alert" className="mt-2 text-xs text-crit">
          {serverError}
        </p>
      )}
    </FormField>
  );
}
