/* ImportSkillDrawer — import a skill from a .md file or a .zip archive.
   Step 1: pick a file → the server extracts the markdown core (nothing saved).
   Step 2: preview with a trust notice, editable name/description/type, the
   body and the archive files that were ignored → save. Imported skills are
   saved DISABLED: someone else's instructions must be read before an agent
   gets them. Nothing from the archive is ever executed. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Drawer, FormField, Icon, Markdown, SelectInput, TextInput } from "@devdigest/ui";
import type { SkillImportPreview, SkillType } from "@devdigest/shared";
import { useCreateSkill, usePreviewSkillImport } from "../../../../lib/hooks/skills";
import { useToast } from "../../../../lib/toast";
import { ApiError } from "../../../../lib/api";
import { SKILL_NAME_RE, SKILL_TYPES } from "../../../../lib/skills";
import { checkImportFile, readFileAsBase64 } from "./helpers";
import { s } from "./styles";

export function ImportSkillDrawer({ onClose }: { onClose: () => void }) {
  const t = useTranslations("skills");
  const tc = useTranslations("skills.config");
  const router = useRouter();
  const toast = useToast();
  const previewImport = usePreviewSkillImport();
  const create = useCreateSkill();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const [over, setOver] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<SkillImportPreview | null>(null);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [type, setType] = React.useState<SkillType>("custom");

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const problem = checkImportFile(file);
    if (problem) {
      setError(t(`import.${problem}`));
      return;
    }
    try {
      const content_base64 = await readFileAsBase64(file);
      const result = await previewImport.mutateAsync({ filename: file.name, content_base64 });
      setPreview(result);
      setName(result.name);
      setDescription(result.description);
      setType(result.type);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const save = () => {
    if (!preview) return;
    if (!SKILL_NAME_RE.test(name)) {
      setError(tc("nameInvalid"));
      return;
    }
    // The preview may not find a description (warned); the API requires one.
    if (!description.trim()) {
      setError(tc("required"));
      return;
    }
    setError(null);
    create.mutate(
      { name, description, type, body: preview.body, source: "imported_file", enabled: false },
      {
        onSuccess: (data) => {
          toast.success(t("import.savedToast", { name: data.name }));
          onClose();
          router.push(`/skills/${data.id}`);
        },
        onError: (e) =>
          setError(e instanceof ApiError && e.status === 409 ? tc("nameTaken") : e.message),
      },
    );
  };

  const footer = preview ? (
    <div style={s.footer}>
      <Button kind="secondary" onClick={() => setPreview(null)} disabled={create.isPending}>
        {t("import.back")}
      </Button>
      <Button kind="primary" icon="Check" onClick={save} disabled={create.isPending}>
        {create.isPending ? t("import.saving") : t("import.save")}
      </Button>
    </div>
  ) : undefined;

  return (
    <Drawer width={720} title={t("import.title")} subtitle={t("import.subtitle")} onClose={onClose} footer={footer}>
      {!preview && (
        <>
          <div
            style={s.drop(over)}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
          >
            <Icon.Upload size={22} />
            <div>{previewImport.isPending ? t("import.reading") : t("import.drop")}</div>
            <Button kind="secondary" size="sm" onClick={() => inputRef.current?.click()} disabled={previewImport.isPending}>
              {t("import.choose")}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".md,.zip"
              data-testid="skill-import-input"
              style={{ display: "none" }}
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div style={s.limit}>{t("import.limit")}</div>
          </div>
          {error && <div style={s.error}>{error}</div>}
        </>
      )}

      {preview && (
        <>
          <div style={s.trust} role="note">
            <Icon.AlertTriangle size={16} style={s.trustIcon} />
            <div>
              <div style={s.trustTitle}>{t("import.trustTitle")}</div>
              <div style={s.trustBody}>{t("import.trustBody")}</div>
            </div>
          </div>
          <div style={s.meta}>
            {t("import.sourceFile")}: <span className="mono">{preview.source_file}</span>
          </div>
          <div style={s.row}>
            <div style={s.grow}>
              <FormField label={tc("name")} required>
                <TextInput value={name} onChange={setName} mono />
              </FormField>
            </div>
            <div style={s.typeCol}>
              <FormField label={tc("type")}>
                <SelectInput
                  value={type}
                  onChange={(v) => setType(v as SkillType)}
                  options={SKILL_TYPES.map((v) => ({ value: v, label: t(`type.${v}`) }))}
                  mono
                />
              </FormField>
            </div>
          </div>
          <FormField label={tc("description")} required hint={tc("descriptionHint")}>
            <TextInput value={description} onChange={setDescription} />
          </FormField>
          {preview.warnings.length > 0 && (
            <>
              <div style={s.sectionLabel}>{t("import.warnings")}</div>
              <ul style={s.warnings}>
                {preview.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </>
          )}
          {preview.ignored_files.length > 0 && (
            <>
              <div style={s.sectionLabel}>{t("import.ignored")}</div>
              <ul style={s.ignored}>
                {preview.ignored_files.map((f) => (
                  <li key={f} className="mono">
                    {f}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div style={s.sectionLabel}>{t("import.bodyPreview")}</div>
          <div style={s.body}>
            <Markdown>{preview.body}</Markdown>
          </div>
          {error && <div style={s.error}>{error}</div>}
        </>
      )}
    </Drawer>
  );
}
