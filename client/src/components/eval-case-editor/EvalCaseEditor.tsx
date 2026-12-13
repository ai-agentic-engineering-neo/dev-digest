/* EvalCaseEditor — create or edit one eval case in a drawer: name, kind, the
   frozen diff (Diff / Files / PR meta tabs), notes and the expected output as
   JSON. Opens prefilled from a finding draft (saves nothing until Save) or
   from a saved case. The diff, title and body are untrusted text: they only
   ever appear in textareas and a file list, never as Markdown or HTML. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Checkbox, Drawer, FormField, SelectInput, Tabs, Textarea, TextInput } from "@devdigest/ui";
import type { EvalCase, EvalCaseDraft } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useCreateEvalCase, useEvalRun, useStartCaseRun, useUpdateEvalCase } from "@/lib/hooks/evals";
import { formatCost } from "@/lib/eval-metrics";
import { useToast } from "@/lib/toast";
import { CASE_KINDS, DIFF_ROWS, DRAWER_WIDTH, EDITOR_TABS, EXPECTED_ROWS, NOTES_ROWS } from "./constants";
import {
  appendSkeleton,
  diffFiles,
  fieldForErrorCode,
  findingSkeleton,
  isUnconfirmedDraft,
  parseExpectationsJson,
  viewFromLastResult,
  viewFromRun,
} from "./helpers";
import { useCaseEditorState } from "./useCaseEditorState";
import { s } from "./styles";

export function EvalCaseEditor({
  agentId,
  initial,
  onClose,
}: {
  agentId: string;
  /** A finding draft, a saved case, or `null` for a new manual case. */
  initial: EvalCaseDraft | EvalCase | null;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const { success } = useToast();
  const st = useCaseEditorState(initial);
  const { form } = st;
  const [runOnSave, setRunOnSave] = React.useState(false);
  const [runId, setRunId] = React.useState<string | null>(null);
  const create = useCreateEvalCase(agentId);
  const update = useUpdateEvalCase();
  const startRun = useStartCaseRun();
  const run = useEvalRun(runId, { poll: true });

  const fromFinding = !!initial?.source_finding_id;
  const files = React.useMemo(() => diffFiles(form.diff), [form.diff]);
  const skeleton = React.useMemo(() => findingSkeleton(form.diff), [form.diff]);
  const parsed = React.useMemo(() => parseExpectationsJson(form.expected), [form.expected]);
  const saving = create.isPending || update.isPending;
  const running = startRun.isPending || run.data?.status === "running" || (!!runId && run.isLoading);
  const canSave = parsed.ok && form.name.trim() !== "" && !saving;
  const runBlock = (run.data && viewFromRun(run.data)) ?? viewFromLastResult(st.saved?.last_result);

  const startCaseRun = (caseId: string) =>
    startRun.mutate(caseId, {
      onSuccess: (r) => setRunId(r.id),
      onError: (e) => st.setErrors({ general: e.message }),
    });

  const onSaved = (stored: EvalCase) => {
    st.markSaved(stored);
    if (runOnSave) {
      startCaseRun(stored.id);
      return;
    }
    success(t("caseEditor.saved"));
    onClose();
  };

  const onSaveError = (e: Error) => {
    const code = e instanceof ApiError ? e.code : undefined;
    const field = fieldForErrorCode(code);
    if (field === "diff") st.setTab("diff");
    st.setErrors(field ? { [field]: e.message } : { general: e.message });
  };

  const save = () => {
    if (!parsed.ok) return;
    st.setErrors({});
    const common = {
      name: form.name.trim(),
      kind: form.kind,
      status: form.status,
      input_diff: form.diff,
      input_meta: { title: form.title, body: form.body },
      expected_output: parsed.value,
      notes: form.notes === "" ? null : form.notes,
    };
    if (st.saved) {
      update.mutate({ id: st.saved.id, patch: common }, { onSuccess: onSaved, onError: onSaveError });
    } else {
      create.mutate(
        { ...common, source_finding_id: initial?.source_finding_id ?? null },
        { onSuccess: onSaved, onError: onSaveError },
      );
    }
  };

  const tabs = EDITOR_TABS.map((tb) => ({ key: tb.key, label: t(`caseEditor.tabs.${tb.labelKey}`) }));
  const title = st.saved ? t("caseEditor.caseTitle", { name: st.saved.name }) : t("caseEditor.newCase");
  const draftOnly = isUnconfirmedDraft(form);
  const saveDisabledHint = st.dirty || !st.saved;

  return (
    <Drawer
      width={DRAWER_WIDTH}
      title={title}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Checkbox checked={runOnSave} onChange={setRunOnSave} label={t("caseEditor.runOnSave")} />
          {saveDisabledHint && <span style={s.muted}>{t("caseEditor.saveFirst")}</span>}
          <Button kind="secondary" disabled={saveDisabledHint || running} onClick={() => st.saved && startCaseRun(st.saved.id)}>
            {running ? t("caseEditor.running") : t("caseEditor.runCase")}
          </Button>
          <Button kind="primary" disabled={!canSave} onClick={save}>
            {saving ? t("caseEditor.saving") : draftOnly ? t("caseEditor.saveDraft") : t("caseEditor.save")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        {draftOnly && (
          <div role="note" style={s.notice}>
            {t("caseEditor.draftNotice")}
          </div>
        )}

        <FormField label={t("caseEditor.nameLabel")} required>
          <TextInput value={form.name} onChange={(v) => st.setField("name", v)} />
        </FormField>

        <div style={s.row}>
          <span style={s.label}>{t("caseEditor.kindLabel")}</span>
          {fromFinding ? (
            <Badge>{t(`caseEditor.kind.${form.kind}`)}</Badge>
          ) : (
            <SelectInput
              aria-label={t("caseEditor.kindLabel")}
              mono={false}
              value={form.kind}
              onChange={(v) => st.setField("kind", v === "must_not_flag" ? "must_not_flag" : "must_find")}
              options={CASE_KINDS.map((k) => ({ value: k, label: t(`caseEditor.kind.${k}`) }))}
            />
          )}
        </div>

        <div>
          <Tabs tabs={tabs} value={st.tab} onChange={(k) => st.setTab(k === "files" ? "files" : k === "meta" ? "meta" : "diff")} pad="0" />
          <div style={s.tabPanel}>
            {st.tab === "diff" && (
              <>
                <Textarea
                  mono
                  rows={DIFF_ROWS}
                  aria-label={t("caseEditor.diffLabel")}
                  placeholder={t("caseEditor.diffPlaceholder")}
                  value={form.diff}
                  onChange={(v) => st.setField("diff", v)}
                />
                {st.errors.diff && (
                  <p role="alert" style={s.error}>
                    {st.errors.diff}
                  </p>
                )}
              </>
            )}
            {st.tab === "files" &&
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
            {st.tab === "meta" && (
              <>
                <FormField label={t("caseEditor.titleLabel")}>
                  <TextInput value={form.title} onChange={(v) => st.setField("title", v)} />
                </FormField>
                <FormField label={t("caseEditor.bodyLabel")}>
                  <Textarea rows={6} value={form.body} onChange={(v) => st.setField("body", v)} />
                </FormField>
              </>
            )}
          </div>
        </div>

        <FormField label={t("caseEditor.notesLabel")}>
          <Textarea rows={NOTES_ROWS} value={form.notes} onChange={(v) => st.setField("notes", v)} />
        </FormField>

        <div>
          <div style={s.expectedHead}>
            <label htmlFor="eval-expected" style={s.label}>
              {t("caseEditor.expectedLabel")}
            </label>
            <span style={parsed.ok ? s.ok : s.bad}>
              {parsed.ok
                ? t("caseEditor.validJson")
                : parsed.kind === "json"
                  ? t("caseEditor.invalidJson")
                  : parsed.message}
            </span>
            <Button
              kind="ghost"
              size="sm"
              disabled={!skeleton}
              onClick={() => skeleton && st.setField("expected", appendSkeleton(form.expected, skeleton))}
            >
              {t("caseEditor.skeleton")}
            </Button>
          </div>
          <Textarea id="eval-expected" mono rows={EXPECTED_ROWS} value={form.expected} onChange={(v) => st.setField("expected", v)} />
          {st.errors.expected && (
            <p role="alert" style={s.error}>
              {st.errors.expected}
            </p>
          )}
        </div>

        {st.errors.general && (
          <p role="alert" style={s.error}>
            {st.errors.general}
          </p>
        )}

        <section aria-label={t("caseEditor.lastRun.heading")} style={s.lastRun}>
          <strong>{t("caseEditor.lastRun.heading")}</strong>
          {running ? (
            <span>{t("caseEditor.running")}</span>
          ) : (
            <>
              <span>{t(`caseEditor.lastRun.status.${runBlock.status}`)}</span>
              {runBlock.status !== "never" && (
                <>
                  <span>{t("caseEditor.lastRun.counts", { expected: runBlock.expected, got: runBlock.predicted })}</span>
                  <span>
                    {runBlock.durationMs == null
                      ? t("common.dash")
                      : t("caseEditor.lastRun.duration", { seconds: (runBlock.durationMs / 1000).toFixed(1) })}{" "}
                    · {formatCost(runBlock.costUsd)}
                  </span>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </Drawer>
  );
}
