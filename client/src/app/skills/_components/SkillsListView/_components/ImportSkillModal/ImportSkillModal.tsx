/* ImportSkillModal — pick a .md / .zip / .skill file → server preview (saves nothing) →
   review the trust banner, the editable draft and the file list → save as a disabled skill. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, Modal } from "@devdigest/ui";
import type { Skill, SkillImportPreview } from "@devdigest/shared";
import { useCreateSkill, useSkillImportPreview } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { SkillFormFields } from "@/components/skills/SkillFormFields";
import { cleanDraft, isDraftValid, type SkillDraft } from "@/components/skills/SkillFormFields/helpers";
import { ImportFileList } from "./_components/ImportFileList";
import { ACCEPTED_EXTENSIONS, MAX_UPLOAD_BYTES, MODAL_WIDTH } from "./constants";
import { checkFile, fileToBase64, formatBytes } from "./helpers";
import { s } from "./styles";

export function ImportSkillModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved?: (skill: Skill) => void;
}) {
  const t = useTranslations("skills");
  const toast = useToast();
  const previewMutation = useSkillImportPreview();
  const create = useCreateSkill();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [reading, setReading] = React.useState(false);
  const [preview, setPreview] = React.useState<SkillImportPreview | null>(null);
  const [draft, setDraft] = React.useState<SkillDraft | null>(null);

  const reset = () => {
    setPreview(null);
    setDraft(null);
    setFileError(null);
    previewMutation.reset();
    create.reset();
    if (inputRef.current) inputRef.current.value = "";
  };

  const onPick = async (file: File | undefined) => {
    reset();
    if (!file) return;
    const problem = checkFile(file);
    if (problem) {
      setFileError(
        problem.kind === "unsupported"
          ? t("import.unsupported")
          : t("import.tooLarge", { size: formatBytes(problem.size), max: formatBytes(problem.max) }),
      );
      return;
    }
    let content: string;
    setReading(true);
    try {
      content = await fileToBase64(file);
    } catch {
      setFileError(t("import.readFailed"));
      return;
    } finally {
      setReading(false);
    }
    previewMutation.mutate(
      { filename: file.name, content_base64: content },
      {
        onSuccess: (p) => {
          setPreview(p);
          setDraft({ ...p.draft });
        },
      },
    );
  };

  const save = async () => {
    if (!draft) return;
    try {
      // No `enabled`: the server saves an imported skill disabled.
      const skill = await create.mutateAsync({ ...cleanDraft(draft), source: "imported_file" });
      toast.success(t("import.saved", { name: skill.name }));
      onSaved?.(skill);
      onClose();
    } catch {
      // Shown inline below (and by the global mutation error toast).
    }
  };

  const busy = reading || previewMutation.isPending;
  const error = fileError ?? previewMutation.error?.message ?? create.error?.message ?? null;
  const canSave = !!preview && !!draft && isDraftValid(draft) && !create.isPending;

  return (
    <Modal
      width={MODAL_WIDTH}
      title={t("import.title")}
      subtitle={t("import.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          {preview && (
            <Button kind="ghost" icon="Upload" onClick={() => inputRef.current?.click()} style={s.footerLeft}>
              {t("import.chooseAnother")}
            </Button>
          )}
          <Button kind="ghost" onClick={onClose}>
            {t("import.cancel")}
          </Button>
          <Button kind="primary" icon="Check" onClick={save} disabled={!canSave}>
            {create.isPending ? t("import.saving") : t("import.save")}
          </Button>
        </div>
      }
    >
      <div style={s.body} data-testid="skill-import">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS.join(",")}
          aria-label={t("import.pick")}
          data-testid="skill-import-input"
          style={s.hiddenInput}
          onChange={(e) => void onPick(e.target.files?.[0])}
        />

        {!preview && (
          <div style={s.pickBox}>
            <Icon.Upload size={22} style={s.pickIcon} />
            <Button kind="secondary" icon="Upload" onClick={() => inputRef.current?.click()} disabled={busy}>
              {t("import.pick")}
            </Button>
            <span style={s.pickHint}>{t("import.pickHint", { max: formatBytes(MAX_UPLOAD_BYTES) })}</span>
            {busy && (
              <span role="status" style={s.pickHint}>
                {reading ? t("import.reading") : t("import.previewing")}
              </span>
            )}
          </div>
        )}

        {error && (
          <div role="alert" style={s.error}>
            {error}
          </div>
        )}

        {preview && draft && (
          <>
            <div role="note" style={s.trust} data-testid="skill-import-trust">
              <Icon.Shield size={16} style={s.trustIcon} />
              <div>
                <div style={s.trustTitle}>{t("import.trustTitle")}</div>
                <div style={s.trustBody}>{t("import.trustBody")}</div>
              </div>
            </div>
            <h3 style={s.h3}>{t("import.draftTitle")}</h3>
            <SkillFormFields value={draft} onChange={setDraft} bodyHint={t("editor.bodyHintCreate")} bodyRows={10} />
            <ImportFileList files={preview.files} warnings={preview.warnings} />
          </>
        )}
      </div>
    </Modal>
  );
}
