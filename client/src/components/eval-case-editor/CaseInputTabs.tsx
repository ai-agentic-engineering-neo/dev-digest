/* CaseInputTabs — the frozen input of a case: Diff / Files / PR meta tabs.
   The diff, title and body are untrusted text: textareas and a file list only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, Tabs, Textarea, TextInput } from "@devdigest/ui";
import { DIFF_ROWS, EDITOR_TABS, type EditorTab } from "./constants";
import { DiffPreview } from "./DiffPreview";
import { toEditorTab, type CaseForm, type DiffFile } from "./helpers";
import { s } from "./styles";

export function CaseInputTabs({
  tab,
  onTab,
  form,
  files,
  diffError,
  onField,
}: {
  tab: EditorTab;
  onTab: (tab: EditorTab) => void;
  form: CaseForm;
  files: DiffFile[];
  diffError: string | undefined;
  onField: <K extends keyof CaseForm>(key: K, value: CaseForm[K]) => void;
}) {
  const t = useTranslations("eval");
  const tabs = EDITOR_TABS.map((tb) => ({ key: tb.key, label: t(`caseEditor.tabs.${tb.labelKey}`) }));

  return (
    <div>
      <Tabs tabs={tabs} value={tab} onChange={(k) => onTab(toEditorTab(k))} pad="0" />
      <div style={s.tabPanel}>
        {tab === "diff" && (
          <>
            <Textarea
              mono
              rows={DIFF_ROWS}
              aria-label={t("caseEditor.diffLabel")}
              placeholder={t("caseEditor.diffPlaceholder")}
              value={form.diff}
              onChange={(v) => onField("diff", v)}
            />
            {form.diff.trim() !== "" && <DiffPreview diff={form.diff} />}
            {diffError && (
              <p role="alert" style={s.error}>
                {diffError}
              </p>
            )}
          </>
        )}
        {tab === "files" &&
          (files.length === 0 ? (
            <p style={s.muted}>{t("caseEditor.filesEmpty")}</p>
          ) : (
            <ul style={s.fileList}>
              {files.map((f, i) => (
                <li key={`${f.path}:${i}`} style={s.fileRow}>
                  <span className="mono">{f.path}</span>
                  <span className="mono">{t("caseEditor.fileCounts", { added: f.additions, removed: f.deletions })}</span>
                </li>
              ))}
            </ul>
          ))}
        {tab === "meta" && (
          <>
            <FormField label={t("caseEditor.titleLabel")}>
              <TextInput value={form.title} onChange={(v) => onField("title", v)} />
            </FormField>
            <FormField label={t("caseEditor.bodyLabel")}>
              <Textarea rows={6} value={form.body} onChange={(v) => onField("body", v)} />
            </FormField>
          </>
        )}
      </div>
    </div>
  );
}
