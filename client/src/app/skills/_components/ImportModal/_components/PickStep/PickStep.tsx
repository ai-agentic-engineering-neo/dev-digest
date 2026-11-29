"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField } from "@devdigest/ui";
import { ACCEPTED_EXTENSIONS } from "../../constants";
import { s } from "../../styles";

export function PickStep({
  busy,
  error,
  onPick,
}: {
  busy: boolean;
  error?: string;
  onPick: (file: File) => void;
}) {
  const t = useTranslations("skills");
  const errorId = React.useId();
  return (
    <div style={s.body}>
      <FormField label={t("import.fileLabel")} hint={t("import.fileHint")}>
        <input
          type="file"
          accept={ACCEPTED_EXTENSIONS.join(",")}
          aria-label={t("import.fileLabel")}
          disabled={busy}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Reset, so picking the same file again (after fixing it) fires a change.
            e.target.value = "";
            if (file) onPick(file);
          }}
          style={s.fileInput}
        />
        {busy && (
          <div role="status" style={s.busy}>
            {t("import.reading")}
          </div>
        )}
        {error && (
          <div id={errorId} role="alert" style={s.error}>
            {error}
          </div>
        )}
      </FormField>
    </div>
  );
}
