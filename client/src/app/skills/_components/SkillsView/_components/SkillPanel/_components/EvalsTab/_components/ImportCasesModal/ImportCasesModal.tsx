/* ImportCasesModal — import shared *.case.json files into a skill: pick files or paste JSON,
   preview (persists nothing: new / same / changed / invalid), tick "Replace" on changed cases,
   confirm. Every value from the files is rendered as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Modal, Textarea } from "@devdigest/ui";
import type { SkillListItem, SkillEvalImportItem } from "@devdigest/shared";
import { useImportSkillCases, usePreviewSkillCaseImport } from "@/lib/hooks/eval";
import { notify } from "@/lib/toast";
import {
  buildBody,
  collectFiles,
  hasWork,
  importRejection,
  type ImportFile,
} from "./helpers";
import { s } from "./styles";

export function ImportCasesModal({
  skill,
  onClose,
}: {
  skill: Pick<SkillListItem, "id" | "name">;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const preview = usePreviewSkillCaseImport(skill.id);
  const doImport = useImportSkillCases(skill.id);
  const [uploaded, setUploaded] = React.useState<ImportFile[]>([]);
  const [pasted, setPasted] = React.useState("");
  const [items, setItems] = React.useState<SkillEvalImportItem[] | null>(null);
  const [replace, setReplace] = React.useState<ReadonlySet<string>>(new Set());
  const [error, setError] = React.useState<string | null>(null);

  const files = collectFiles(uploaded, pasted);
  // any change of the input invalidates the preview
  const resetPreview = () => {
    setItems(null);
    setReplace(new Set());
    setError(null);
  };

  const rejectionText = (e: unknown): string => {
    const r = importRejection(e);
    if (r) {
      const key = ["invalid_json", "unknown_schema_version", "too_large", "too_many_cases"].includes(r.reason)
        ? r.reason
        : "generic";
      return t(`skillEvals.import.reject.${key}`, { file: r.file });
    }
    return e instanceof Error ? e.message : String(e);
  };

  const onFiles = async (list: FileList | null) => {
    const picked = await Promise.all(Array.from(list ?? []).map(async (f) => ({ name: f.name, content: await f.text() })));
    setUploaded(picked);
    resetPreview();
  };

  const runPreview = () => {
    setError(null);
    preview.mutate(buildBody(files, []), {
      onSuccess: (r) => setItems(r.items),
      onError: (e) => {
        setItems(null);
        setError(rejectionText(e));
      },
    });
  };

  const confirm = () =>
    doImport.mutate(buildBody(files, [...replace]), {
      onSuccess: (r) => {
        notify.success(t("skillEvals.import.result", r));
        onClose();
      },
      onError: (e) => setError(rejectionText(e)),
    });

  const toggle = (name: string, on: boolean) =>
    setReplace((prev) => {
      const next = new Set(prev);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });

  return (
    <Modal
      width={760}
      title={t("skillEvals.import.title")}
      subtitle={t("skillEvals.import.subtitle", { skill: skill.name })}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("skillEvals.import.cancel")}
          </Button>
          <Button kind="secondary" disabled={files.length === 0} loading={preview.isPending} onClick={runPreview}>
            {preview.isPending ? t("skillEvals.import.previewing") : t("skillEvals.import.preview")}
          </Button>
          <Button
            kind="primary"
            disabled={!items || !hasWork(items, replace)}
            loading={doImport.isPending}
            onClick={confirm}
          >
            {t("skillEvals.import.confirm")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <label style={s.label}>
          {t("skillEvals.import.files")}
          <input
            type="file"
            accept=".json"
            multiple
            onChange={(e) => void onFiles(e.target.files)}
          />
        </label>
        <div style={s.label}>
          {t("skillEvals.import.paste")}
          <Textarea
            mono
            rows={6}
            value={pasted}
            placeholder={t("skillEvals.import.pastePlaceholder")}
            onChange={(v) => {
              setPasted(v);
              resetPreview();
            }}
          />
        </div>
        {error && (
          <div role="alert" style={s.error}>
            {error}
          </div>
        )}
        {items && (
          <div style={s.scroll}>
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>{t("skillEvals.import.colStatus")}</th>
                  <th style={s.th}>{t("skillEvals.import.colName")}</th>
                  <th style={s.th}>{t("skillEvals.import.colFile")}</th>
                  <th style={s.th}>{t("skillEvals.import.colDetail")}</th>
                  <th style={s.th}>{t("skillEvals.import.colReplace")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={`${i.file}:${i.index}`}>
                    <td style={s.td}>{t(`skillEvals.import.status.${i.status}`)}</td>
                    <td style={s.td} className="mono">
                      {i.name ?? "—"}
                    </td>
                    <td style={{ ...s.td, ...s.muted }}>{i.file}</td>
                    <td style={s.td}>
                      {i.status === "invalid" && i.reason
                        ? i.field
                          ? t("skillEvals.import.fieldReason", { field: i.field, reason: i.reason })
                          : i.reason
                        : ""}
                    </td>
                    <td style={s.td}>
                      {i.status === "changed" && i.name && (
                        <Checkbox
                          checked={replace.has(i.name)}
                          onChange={(on) => toggle(i.name as string, on)}
                          label={<span style={{ position: "absolute", left: -9999 }}>{t("skillEvals.import.replace", { name: i.name })}</span>}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!hasWork(items, replace) && <div style={{ ...s.muted, marginTop: 8 }}>{t("skillEvals.import.nothingToImport")}</div>}
          </div>
        )}
      </div>
    </Modal>
  );
}
