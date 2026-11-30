"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, Modal } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useCreateSkill, type SkillInput } from "../../../../lib/hooks/skills";
import {
  MAX_ARCHIVE_BYTES,
  parseSkillFile,
  SkillImportError,
  type SkillImportErrorCode,
} from "../../../../lib/skill-import";
import { SkillForm } from "../SkillForm";
import { isValidSkill } from "../SkillForm/helpers";
import { s } from "./styles";

/** Import from .md / .zip: parse locally, preview + edit, save only on confirm. */
export function ImportSkillModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (skill: Skill) => void;
}) {
  const t = useTranslations("skills");
  const create = useCreateSkill();
  const [draft, setDraft] = React.useState<SkillInput | null>(null);
  const [skipped, setSkipped] = React.useState<string[]>([]);
  const [error, setError] = React.useState<SkillImportErrorCode | null>(null);

  const pick = async (file: File | undefined) => {
    setDraft(null);
    setSkipped([]);
    setError(null);
    if (!file) return;
    try {
      // Checked before reading, so a huge file is never loaded into memory.
      if (file.size > MAX_ARCHIVE_BYTES) throw new SkillImportError("too_large");
      const parsed = parseSkillFile(file.name, new Uint8Array(await file.arrayBuffer()));
      setDraft({
        name: parsed.name,
        description: parsed.description,
        type: "custom",
        body: parsed.body,
      });
      setSkipped(parsed.skipped);
    } catch (e) {
      setError(e instanceof SkillImportError ? e.code : "invalid_zip");
    }
  };

  return (
    <Modal
      width={680}
      title={t("import.title")}
      subtitle={t("import.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("editor.cancel")}
          </Button>
          <Button
            kind="primary"
            icon="Check"
            loading={create.isPending}
            disabled={!draft || !isValidSkill(draft)}
            onClick={() =>
              draft && create.mutate({ ...draft, source: "imported_file" }, { onSuccess: onSaved })
            }
          >
            {t("import.confirm")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <input
          type="file"
          accept=".md,.zip"
          aria-label={t("import.fileLabel")}
          onChange={(e) => void pick(e.target.files?.[0])}
          style={s.file}
        />
        {error && (
          <div role="alert" style={s.error}>
            {t(`import.errors.${error}`)}
          </div>
        )}
        {draft && (
          <>
            <div style={s.warning}>
              <Icon.AlertTriangle size={16} style={s.warningIcon} />
              <span>{t("import.trustWarning")}</span>
            </div>
            {skipped.length > 0 && (
              <div style={s.skipped}>
                <div>{t("import.skipped", { count: skipped.length })}</div>
                <ul style={s.skippedList}>
                  {skipped.map((path, i) => (
                    <li key={i} className="mono">
                      {path}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <SkillForm value={draft} onChange={setDraft} />
          </>
        )}
      </div>
    </Modal>
  );
}
