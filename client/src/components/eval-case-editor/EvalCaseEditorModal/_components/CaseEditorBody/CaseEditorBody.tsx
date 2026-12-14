/* CaseEditorBody — the editable form of the eval case modal. State starts from `draft`;
   the parent remounts it (key) when the draft source changes, so no prop→state sync. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal, Tabs, TextInput, Textarea, FormField, Button, Badge } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { useCreateEvalCase, useUpdateEvalCase } from "@/lib/hooks/eval";
import {
  appendExpectation,
  parseExpectations,
  toInlineError,
  SKELETON,
  WHOLE_DIFF,
  type CaseDraft,
  type CaseOwner,
  type InlineError,
} from "../../helpers";
import { s } from "../../styles";

type InputTab = "diff" | "files" | "prMeta";

export function CaseEditorBody({
  draft,
  owner,
  caseId,
  onClose,
  onSaved,
  onTrimToFile,
}: {
  draft: CaseDraft;
  owner: CaseOwner;
  caseId?: string;
  onClose: () => void;
  onSaved?: (c: EvalCase) => void;
  /** Offered only when the full-PR preview was too large. */
  onTrimToFile?: () => void;
}) {
  const t = useTranslations("eval");
  const create = useCreateEvalCase(owner);
  const update = useUpdateEvalCase();
  const [name, setName] = React.useState(draft.name);
  const [tab, setTab] = React.useState<InputTab>("diff");
  const [expText, setExpText] = React.useState(draft.expectationsText);
  const [diff, setDiff] = React.useState(draft.input_diff);
  const [prTitle, setPrTitle] = React.useState(draft.pr_meta.title);
  const [prDesc, setPrDesc] = React.useState(draft.pr_meta.description ?? "");
  const [error, setError] = React.useState<InlineError | null>(null);

  const parsed = React.useMemo(() => parseExpectations(expText), [expText]);
  const pending = create.isPending || update.isPending;
  const canSave = name.trim().length > 0 && parsed.ok && diff.length > 0 && !draft.too_large && !pending;

  const save = async () => {
    if (!parsed.ok) return;
    setError(null);
    const pr_meta = { title: prTitle, description: prDesc || null };
    try {
      const saved = caseId
        ? await update.mutateAsync({
            id: caseId,
            patch: { name: name.trim(), expectations: parsed.value },
          })
        : await create.mutateAsync({
            name: name.trim(),
            input_diff: diff,
            pr_meta: draft.editableInput ? pr_meta : draft.pr_meta,
            expectations: parsed.value,
            notes: draft.notes,
            ...(draft.source_finding_id ? { source_finding_id: draft.source_finding_id } : {}),
          });
      onSaved?.(saved);
      onClose();
    } catch (e) {
      setError(toInlineError(e));
    }
  };

  const lr = draft.last_result;
  const fieldError = (field: string) =>
    error?.field === field ? (
      <div role="alert" style={s.error}>
        {t("caseEditor.fieldError", { field, message: error.message })}
      </div>
    ) : null;

  return (
    <Modal
      width={980}
      title={caseId ? t("caseEditor.title", { name: draft.name }) : t("caseEditor.newTitle")}
      subtitle={t("caseEditor.subtitle", { agent: owner.name })}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("caseEditor.cancel")}
          </Button>
          <Button kind="primary" disabled={!canSave} onClick={save}>
            {pending ? t("caseEditor.saving") : t("caseEditor.save")}
          </Button>
        </div>
      }
    >
      {draft.status === "draft" && (
        <div role="note" style={s.banner("info")}>
          {t("caseEditor.draftNotice")}
        </div>
      )}
      {draft.too_large && (
        <div role="alert" style={s.banner("warn")}>
          <span>{t("caseEditor.tooLarge", { lines: draft.changed_lines ?? 0 })}</span>
          {onTrimToFile && (
            <Button size="sm" kind="secondary" onClick={onTrimToFile}>
              {t("caseEditor.trimToFile")}
            </Button>
          )}
        </div>
      )}
      <div style={s.grid}>
        <div style={s.col}>
          <FormField label={t("caseEditor.name")} required>
            <TextInput value={name} onChange={setName} placeholder={t("caseEditor.namePlaceholder")} mono />
            {fieldError("name")}
          </FormField>
          <div style={s.label}>{t("caseEditor.input")}</div>
          <Tabs
            pad="0"
            value={tab}
            onChange={(k) => setTab(k as InputTab)}
            tabs={[
              { key: "diff", label: t("caseEditor.tabs.diff") },
              { key: "files", label: t("caseEditor.tabs.files") },
              { key: "prMeta", label: t("caseEditor.tabs.prMeta") },
            ]}
          />
          <div style={{ marginTop: 12 }}>
            {tab === "diff" &&
              (draft.editableInput ? (
                <Textarea mono rows={12} value={diff} onChange={setDiff} placeholder={t("caseEditor.diffPlaceholder")} />
              ) : (
                <pre className="mono" style={s.pre}>
                  {diff}
                </pre>
              ))}
            {tab === "files" && (
              <pre className="mono" style={s.pre}>
                {draft.input_files.join("\n")}
              </pre>
            )}
            {tab === "prMeta" &&
              (draft.editableInput ? (
                <>
                  <FormField label={t("caseEditor.prTitle")}>
                    <TextInput value={prTitle} onChange={setPrTitle} />
                  </FormField>
                  <FormField label={t("caseEditor.prDescription")}>
                    <Textarea rows={4} value={prDesc} onChange={setPrDesc} />
                  </FormField>
                </>
              ) : (
                <pre style={s.pre}>
                  {draft.pr_meta.title}
                  {"\n\n"}
                  {draft.pr_meta.description ?? ""}
                </pre>
              ))}
          </div>
        </div>
        <div style={s.col}>
          <div style={s.expHead}>
            <span style={{ ...s.label, marginBottom: 0 }}>{t("caseEditor.expected")}</span>
            {parsed.ok ? (
              <Badge color="var(--ok)">{t("caseEditor.validJson")}</Badge>
            ) : (
              <Badge color="var(--crit)">
                {parsed.kind === "json"
                  ? t("caseEditor.invalidJson")
                  : t("caseEditor.invalidAt", { path: parsed.path, message: parsed.message })}
              </Badge>
            )}
            <span style={s.spacer} />
            <Button size="sm" kind="ghost" onClick={() => setExpText((x) => appendExpectation(x, SKELETON))}>
              {t("caseEditor.addSkeleton")}
            </Button>
            <Button size="sm" kind="ghost" onClick={() => setExpText((x) => appendExpectation(x, WHOLE_DIFF))}>
              {t("caseEditor.expectNone")}
            </Button>
          </div>
          <Textarea mono rows={14} value={expText} onChange={setExpText} />
          {fieldError("expectations")}
          {error && error.field !== "name" && error.field !== "expectations" && (
            <div role="alert" style={s.error}>
              {error.field ? t("caseEditor.fieldError", { field: error.field, message: error.message }) : error.message}
            </div>
          )}
          <div style={s.resultBox}>
            {lr
              ? t("caseEditor.lastResult", {
                  status: t(`caseStatus.${lr.status}`),
                  expected: lr.expected_count,
                  found: lr.found_count,
                })
              : t("caseStatus.neverRun")}
          </div>
        </div>
      </div>
    </Modal>
  );
}
