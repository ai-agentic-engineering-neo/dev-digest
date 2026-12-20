/* PreviewStep — step 2: the files the export creates. An editable file opens in a text editor
   (contents are never rendered as markup); the runner bundle is listed read-only with its size. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Textarea } from "@devdigest/ui";
import type { CiFile } from "@devdigest/shared";
import { s } from "./styles";

export function PreviewStep({
  files,
  loading,
  error,
  selectedPath,
  edits,
  secretPath,
  onSelect,
  onEdit,
  onRetry,
}: {
  files: readonly CiFile[] | undefined;
  loading: boolean;
  error: string | null;
  selectedPath: string | null;
  edits: Readonly<Record<string, string>>;
  secretPath: string | null;
  onSelect: (path: string) => void;
  onEdit: (path: string, value: string, original: string) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("ci.exportWizard.preview");
  const tInstall = useTranslations("ci.exportWizard.installStep");
  const secret = secretPath ? (
    <p role="alert" style={s.secret}>
      {tInstall("secretInBundle", { path: secretPath })}
    </p>
  ) : null;

  if (error) {
    return (
      <div role="alert" style={s.error}>
        <strong>{t("errorTitle")}</strong>
        <p style={s.errorText}>{error}</p>
        <Button kind="secondary" icon="RefreshCw" onClick={onRetry}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  if (loading || !files) return <p style={s.muted}>{t("loading")}</p>;

  const selected = files.find((f) => f.path === selectedPath) ?? null;
  return (
    <div>
      {secret}
      <div style={s.layout}>
        <div>
          <div style={s.heading}>{t("filesToCreate")}</div>
          <ul style={s.list}>
            {files.map((f) => (
              <li key={f.path}>
                <button type="button" aria-pressed={f.path === selectedPath} style={s.file(f.path === selectedPath)} onClick={() => onSelect(f.path)}>
                  <span className="mono">{f.path}</span>
                  {f.editable && f.path in edits && <Badge>{t("edited")}</Badge>}
                  {!f.editable && <Badge>{t("readOnly")}</Badge>}
                  {!f.editable && f.size_bytes != null && <span>{t("size", { size: f.size_bytes })}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div>
          {selected?.editable && (
            <Textarea
              mono
              rows={18}
              aria-label={t("editorLabel", { path: selected.path })}
              value={edits[selected.path] ?? selected.contents}
              onChange={(v) => onEdit(selected.path, v, selected.contents)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
