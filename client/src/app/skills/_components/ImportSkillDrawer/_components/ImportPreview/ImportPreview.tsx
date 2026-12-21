/* ImportPreview — the import drawer's second step: the trust warning, the
   editable fields, the body (rendered or raw) and what the server skipped or
   warned about. The drawer owns the values and saves them. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Card, Icon, Markdown } from "@devdigest/ui";
import { SKILL_BODY_MAX } from "@/domains/skills/constants";
import type { SkillFormErrorKeysType, SkillFormValues } from "@/domains/skills/schemas";
import { SkillBodyEditor } from "../../../SkillBodyEditor";
import { SkillFormFields } from "../../../SkillFormFields";

type BodyViewType = "rendered" | "raw";

/** Height of the body views in the drawer; the editor page uses 460. */
const IMPORT_BODY_HEIGHT = 360;

interface IImportPreviewProps {
  filename: string;
  values: SkillFormValues;
  /** Message keys of the errors to show; empty until the user confirms. */
  errorKeys: SkillFormErrorKeysType;
  /** Archive entries that were not imported (scripts and other files). */
  skippedFiles: string[];
  warnings: string[];
  onChange: (patch: Partial<SkillFormValues>) => void;
}

export function ImportPreview({ filename, values, errorKeys, skippedFiles, warnings, onChange }: IImportPreviewProps) {
  const t = useTranslations("skills");
  const [bodyView, setBodyView] = useState<BodyViewType>("rendered");

  const handleShowRendered = () => {
    setBodyView("rendered");
  };

  const handleShowRaw = () => {
    setBodyView("raw");
  };

  return (
    <div className="flex flex-col gap-5">
      <div role="note" className="flex gap-2.5 rounded-lg border border-warn bg-warn-bg p-3 text-[13px] leading-snug">
        <Icon.AlertTriangle size={16} className="mt-px shrink-0 text-warn" />
        <span>{t("import.trustWarning")}</span>
      </div>

      <div className="mono flex items-center gap-1.5 text-xs text-text-muted">
        <Icon.FileText size={12} />
        {t("import.fromFile", { filename })}
      </div>

      <div>
        <SkillFormFields values={values} errorKeys={errorKeys} onChange={onChange} isBodyEditable={false} />
      </div>

      <div>
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[13px] font-semibold text-text-secondary">{t("import.bodyLabel")}</span>
          <div className="ml-auto flex gap-1">
            <Button
              kind="tertiary"
              size="sm"
              icon="Eye"
              active={bodyView === "rendered"}
              aria-pressed={bodyView === "rendered"}
              onClick={handleShowRendered}
            >
              {t("import.showRendered")}
            </Button>
            <Button
              kind="tertiary"
              size="sm"
              icon="Code"
              active={bodyView === "raw"}
              aria-pressed={bodyView === "raw"}
              onClick={handleShowRaw}
            >
              {t("import.showRaw")}
            </Button>
          </div>
        </div>
        {/* The same two views as the skill editor: the Preview tab's card and the Config tab's editor. */}
        {bodyView === "rendered" ? (
          <Card style={{ maxHeight: IMPORT_BODY_HEIGHT, overflow: "auto" }}>
            <Markdown variant="document">{values.body}</Markdown>
          </Card>
        ) : (
          <SkillBodyEditor
            value={values.body}
            fileName={`${values.name.trim() || "skill"}.md`}
            height={IMPORT_BODY_HEIGHT}
            isReadOnly
          />
        )}
        {errorKeys.body && (
          <p role="alert" className="mt-1.5 text-xs text-crit">
            {t(errorKeys.body, { max: SKILL_BODY_MAX })}
          </p>
        )}
      </div>

      {skippedFiles.length > 0 && (
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-text-secondary">
            <Icon.Lock size={13} />
            {t("import.skippedTitle")}
          </div>
          <ul className="m-0 list-none p-0">
            {skippedFiles.map((skippedFile) => {
              return (
                <li key={skippedFile} className="mono py-0.5 text-xs text-text-muted">
                  {skippedFile}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {warnings.length > 0 && (
        <div>
          <div className="mb-1.5 text-[13px] font-semibold text-text-secondary">{t("import.warningsTitle")}</div>
          <ul className="m-0 list-disc pl-5">
            {warnings.map((warning) => {
              return (
                <li key={warning} className="py-0.5 text-xs text-warn">
                  {warning}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
