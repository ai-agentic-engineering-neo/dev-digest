/* ImportSkillModal — import a skill from a .md or .zip. Step 1 sends the file
   to the server's preview endpoint (nothing stored); step 2 shows the parsed
   core, what was used / skipped, and a trust warning. Only "Save skill" creates
   the skill — disabled, source imported_file. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, FormField, Icon, Markdown, Modal, SelectInput, TextInput, Textarea } from "@devdigest/ui";
import type { SkillImportPreview, SkillType } from "@devdigest/shared";
import { SKILL_TYPES } from "@/components/skill-type-badge";
import { useCreateSkill, usePreviewSkillImport } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { notify } from "@/lib/toast";
import { IMPORT_ACCEPT } from "./constants";
import { bytesToBase64, checkSkillFile, sortImportFiles } from "./helpers";

interface Draft {
  name: string;
  description: string;
  type: SkillType;
}

async function readBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") return new Uint8Array(await file.arrayBuffer());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

export function ImportSkillModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const previewImport = usePreviewSkillImport();
  const create = useCreateSkill();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [preview, setPreview] = React.useState<SkillImportPreview | null>(null);
  const [draft, setDraft] = React.useState<Draft>({ name: "", description: "", type: "custom" });
  const [error, setError] = React.useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const invalid = checkSkillFile(file);
    if (invalid) {
      setError(t(invalid));
      return;
    }
    try {
      const bytes = await readBytes(file);
      const result = await previewImport.mutateAsync({ filename: file.name, content_base64: bytesToBase64(bytes) });
      setPreview(result);
      setDraft({ name: result.name, description: result.description, type: result.type });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("import.parseFailed"));
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const save = async () => {
    if (!preview) return;
    if (!draft.name.trim() || !draft.description.trim()) {
      setError(t("editor.required"));
      return;
    }
    setError(null);
    try {
      const skill = await create.mutateAsync({
        name: draft.name.trim(),
        description: draft.description.trim(),
        type: draft.type,
        body: preview.body,
        source: "imported_file",
        enabled: false,
      });
      notify.success(t("import.saved", { name: skill.name }));
      onClose();
      router.push(`/skills/${skill.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("editor.saveFailed"));
    }
  };

  const reset = () => {
    setPreview(null);
    setError(null);
  };

  const footer = (
    <div className="flex items-center gap-2">
      {preview && (
        <Button kind="ghost" size="sm" icon="ChevronLeft" onClick={reset}>
          {t("import.back")}
        </Button>
      )}
      <div className="ml-auto flex gap-2">
        <Button kind="secondary" size="sm" onClick={onClose}>
          {t("import.cancel")}
        </Button>
        {preview && (
          <Button kind="primary" size="sm" icon="Check" loading={create.isPending} disabled={create.isPending} onClick={save}>
            {create.isPending ? t("import.saving") : t("import.save")}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Modal width={820} title={t("import.title")} subtitle={t("import.subtitle")} onClose={onClose} footer={footer}>
      <div className="flex flex-col gap-4 p-6">
        {error && (
          <div role="alert" className="rounded-md border border-crit bg-crit-bg px-3 py-2 text-sm text-crit">
            {error}
          </div>
        )}

        {!preview ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong p-8 text-center">
            <Icon.Upload size={22} className="text-text-muted" />
            <span className="text-sm font-semibold text-text-primary">
              {previewImport.isPending ? t("import.parsing") : t("import.pick")}
            </span>
            <span className="text-xs text-text-muted">{t("import.pickHint")}</span>
            <input
              ref={inputRef}
              type="file"
              accept={IMPORT_ACCEPT}
              aria-label={t("import.fileLabel")}
              className="sr-only"
              disabled={previewImport.isPending}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
        ) : (
          <>
            <div className="flex gap-3 rounded-md border border-warn bg-warn-bg px-3 py-3" data-testid="import-trust-warning">
              <Icon.AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" />
              <div className="text-sm">
                <div className="font-semibold text-text-primary">{t("import.trustTitle")}</div>
                <div className="text-text-secondary">{t("import.trustBody")}</div>
              </div>
            </div>

            {preview.warnings.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-semibold uppercase text-text-muted">{t("import.warnings")}</div>
                <ul className="list-disc pl-5 text-sm text-text-secondary">
                  {preview.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <FormField label={t("import.nameLabel")} required>
              <TextInput
                mono
                aria-label={t("import.nameLabel")}
                value={draft.name}
                onChange={(v) => setDraft((d) => ({ ...d, name: v }))}
              />
            </FormField>
            <FormField label={t("import.descriptionLabel")} hint={t("import.descriptionHint")} required>
              <Textarea rows={2} value={draft.description} onChange={(v) => setDraft((d) => ({ ...d, description: v }))} />
            </FormField>
            <FormField label={t("import.typeLabel")}>
              <SelectInput
                mono={false}
                value={draft.type}
                onChange={(v) => setDraft((d) => ({ ...d, type: v as SkillType }))}
                options={SKILL_TYPES.map((type) => ({ value: type, label: t(`type.${type}`) }))}
              />
            </FormField>

            <div>
              <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase text-text-muted">
                {t("import.files")}
                <span className="font-normal normal-case">{t("import.sourceKind", { kind: preview.source_kind })}</span>
              </div>
              <ul className="flex flex-col divide-y divide-border rounded-md border border-border" data-testid="import-files">
                {sortImportFiles(preview.files).map((f) => (
                  <li key={f.path} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <Badge
                      color={f.status === "used" ? "var(--ok)" : "var(--text-muted)"}
                      bg={f.status === "used" ? "var(--ok-bg)" : "var(--bg-hover)"}
                    >
                      {f.status === "used" ? t("import.used") : t("import.skipped")}
                    </Badge>
                    <span className="flex-1 truncate font-mono text-text-primary">{f.path}</span>
                    <span className="text-xs text-text-muted">{f.reason}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <div className="mb-1 text-xs font-semibold uppercase text-text-muted">{t("import.bodyPreview")}</div>
              <div className="max-h-[320px] overflow-auto rounded-md border border-border bg-bg-surface p-4 text-sm" data-testid="import-body-preview">
                <Markdown>{preview.body}</Markdown>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
