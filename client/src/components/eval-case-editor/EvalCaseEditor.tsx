/* EvalCaseEditor — create or edit one eval case in a two-column modal: name, kind, the
   frozen diff (Diff / Files / PR meta tabs), notes and the expected output as
   JSON. Opens prefilled from a finding draft (saves nothing until Save) or
   from a saved case. The diff, title and body are untrusted text: they only
   ever appear in textareas and a file list, never as Markdown or HTML. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, FormField, Modal, SelectInput, Textarea, TextInput, Toggle } from "@devdigest/ui";
import type { EvalCase, EvalCaseDraft } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useCreateEvalCase, useEvalRun, useStartCaseRun, useUpdateEvalCase } from "@/lib/hooks/evals";
import { isRunActive } from "@/lib/eval-metrics";
import { useToast } from "@/lib/toast";
import { CASE_KINDS, MODAL_WIDTH, NOTES_ROWS } from "./constants";
import {
  diffFiles,
  fieldForErrorCode,
  findingSkeleton,
  isUnconfirmedDraft,
  parseExpectationsJson,
  toCaseKind,
  viewFromLastResult,
  viewFromRun,
} from "./helpers";
import { CaseInputTabs } from "./CaseInputTabs";
import { ExpectedOutput } from "./ExpectedOutput";
import { LastRunBlock } from "./LastRunBlock";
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
  const running = startRun.isPending || isRunActive(run.data) || (!!runId && run.isLoading);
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

  const title = st.saved ? t("caseEditor.caseTitle", { name: st.saved.name }) : t("caseEditor.newCase");
  const draftOnly = isUnconfirmedDraft(form);
  const saveDisabledHint = st.dirty || !st.saved;

  return (
    <Modal
      width={MODAL_WIDTH}
      title={title}
      subtitle={t("caseEditor.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <span style={s.toggleRow}>
            <Toggle on={runOnSave} onChange={setRunOnSave} aria-label={t("caseEditor.runOnSave")} />
            {t("caseEditor.runOnSave")}
          </span>
          {saveDisabledHint && <span style={s.muted}>{t("caseEditor.saveFirst")}</span>}
          <div style={s.footerActions}>
            <Button kind="ghost" onClick={onClose}>
              {t("caseEditor.cancel")}
            </Button>
            <Button kind="secondary" icon="Play" disabled={saveDisabledHint || running} onClick={() => st.saved && startCaseRun(st.saved.id)}>
              {running ? t("caseEditor.running") : t("caseEditor.runCase")}
            </Button>
            <Button kind="primary" icon="Check" disabled={!canSave} onClick={save}>
              {saving ? t("caseEditor.saving") : draftOnly ? t("caseEditor.saveDraft") : t("caseEditor.save")}
            </Button>
          </div>
        </div>
      }
    >
      <div style={s.columns}>
        <div style={s.colLeft}>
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
                onChange={(v) => st.setField("kind", toCaseKind(v))}
                options={CASE_KINDS.map((k) => ({ value: k, label: t(`caseEditor.kind.${k}`) }))}
              />
            )}
          </div>

          <CaseInputTabs
            tab={st.tab}
            onTab={st.setTab}
            form={form}
            files={files}
            diffError={st.errors.diff}
            onField={st.setField}
          />

          <FormField label={t("caseEditor.notesLabel")}>
            <Textarea rows={NOTES_ROWS} value={form.notes} onChange={(v) => st.setField("notes", v)} />
          </FormField>
        </div>

        <div style={s.colRight}>
          <ExpectedOutput
            value={form.expected}
            parsed={parsed}
            skeleton={skeleton}
            error={st.errors.expected}
            onChange={(v) => st.setField("expected", v)}
          />

          {st.errors.general && (
            <p role="alert" style={s.error}>
              {st.errors.general}
            </p>
          )}

          <LastRunBlock view={runBlock} running={running} />
        </div>
      </div>
    </Modal>
  );
}
