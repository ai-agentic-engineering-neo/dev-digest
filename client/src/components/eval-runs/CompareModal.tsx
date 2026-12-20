/* CompareModal — two finished runs side by side: each run's model and versions,
   the metric changes (old → new, better / worse in colour and in words), the
   cases whose result flipped, and a line diff of the two system prompts.
   Promote makes the newer run's agent version the active one. Prompts are plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal, Skeleton } from "@devdigest/ui";
import type { EvalRunSummary } from "@devdigest/shared";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DiffViewer } from "@/components/diff-viewer";
import { usePromoteAgentVersion } from "@/lib/hooks/agents";
import { useEvalRun } from "@/lib/hooks/evals";
import { lineDiffToPatch } from "@/lib/line-diff";
import { useToast } from "@/lib/toast";
import { COMPARE_METRICS, COMPARE_WIDTH } from "./constants";
import { canPromote, compareRows, flippedCases, formatRunTime, orderOldNew } from "./helpers";
import { s } from "./styles";

function RunCard({ run, label }: { run: EvalRunSummary; label: string }) {
  const t = useTranslations("eval");
  return (
    <div style={s.runCard}>
      <strong>{label}</strong>
      <span>{t("compare.model", { model: run.model })}</span>
      <span>{t("compare.agentVersion", { version: run.agent_version })}</span>
      <span>{t("compare.datasetVersion", { version: run.dataset_version })}</span>
      <span>{formatRunTime(run.started_at)}</span>
    </div>
  );
}

export function CompareModal({
  agentId,
  currentVersion,
  runs,
  onClose,
}: {
  agentId: string;
  currentVersion: number;
  /** Exactly the two runs to compare, in any order. */
  runs: EvalRunSummary[];
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const { success } = useToast();
  const [confirming, setConfirming] = React.useState(false);
  const promote = usePromoteAgentVersion();
  const [older, newer] = orderOldNew(runs[0]!, runs[1]!);
  const oldDetail = useEvalRun(older.id);
  const newDetail = useEvalRun(newer.id);

  const rows = compareRows(COMPARE_METRICS, older, newer);
  const flips = oldDetail.data && newDetail.data ? flippedCases(oldDetail.data, newDetail.data) : [];
  const promptDiff =
    oldDetail.data && newDetail.data
      ? lineDiffToPatch(oldDetail.data.config.system_prompt, newDetail.data.config.system_prompt)
      : null;
  const loading = oldDetail.isLoading || newDetail.isLoading;
  const offerPromote = canPromote(newer, currentVersion);

  const doPromote = () => {
    setConfirming(false);
    promote.mutate(
      { agentId, version: newer.agent_version },
      {
        onSuccess: (agent) => {
          success(t("compare.promoted", { version: newer.agent_version, saved: agent.version }));
          onClose();
        },
      },
    );
  };

  return (
    <>
      <Modal
        width={COMPARE_WIDTH}
        title={t("compare.title")}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            {offerPromote && (
              <Button kind="primary" disabled={promote.isPending} onClick={() => setConfirming(true)}>
                {t("compare.promote", { version: newer.agent_version })}
              </Button>
            )}
            <Button kind="secondary" onClick={onClose}>
              {t("compare.close")}
            </Button>
          </div>
        }
      >
        <div style={s.modalBody}>
          <div style={s.runsHead}>
            <RunCard run={older} label={t("compare.older")} />
            <RunCard run={newer} label={t("compare.newer")} />
          </div>

          {older.dataset_version !== newer.dataset_version && (
            <div role="note" style={s.warn}>
              {t("compare.differentDatasets")}
            </div>
          )}

          <div>
            {rows.map((r) => (
              <div key={r.metric} style={s.metricRow}>
                <span>{t(`compare.metrics.${COMPARE_METRICS.find((m) => m.metric === r.metric)?.labelKey}`)}</span>
                <span className="mono">
                  {r.oldText} → {r.newText}
                </span>
                <span style={s.verdict(r.verdict)}>
                  {r.change}
                  {r.verdict && r.verdict !== "same" ? ` · ${t(`common.${r.verdict}`)}` : ""}
                </span>
              </div>
            ))}
          </div>

          {loading && <Skeleton height={120} />}

          {(oldDetail.isError || newDetail.isError) && (
            <p role="alert" style={s.error}>
              {t("compare.loadError")}
            </p>
          )}

          {oldDetail.data && newDetail.data && (
            <>
              <section>
                <h3 style={s.sectionTitle}>{t("compare.flipped")}</h3>
                {flips.length === 0 ? (
                  <span style={s.muted}>{t("compare.noFlips")}</span>
                ) : (
                  <ul>
                    {flips.map((f) => (
                      <li key={f.case_id}>
                        {t("compare.flip", { name: f.name, from: t(`compare.result.${f.from}`), to: t(`compare.result.${f.to}`) })}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h3 style={s.sectionTitle}>{t("compare.promptDiff")}</h3>
                {promptDiff ? (
                  <DiffViewer
                    files={[
                      { path: t("compare.promptFile"), additions: promptDiff.additions, deletions: promptDiff.deletions, patch: promptDiff.patch },
                    ]}
                  />
                ) : (
                  <span style={s.muted}>{t("compare.promptSame")}</span>
                )}
              </section>
            </>
          )}

          {promote.error && (
            <p role="alert" style={s.error}>
              {promote.error.message}
            </p>
          )}
        </div>
      </Modal>
      {confirming && (
        <ConfirmDialog
          title={t("compare.promoteTitle", { version: newer.agent_version })}
          message={t("compare.promoteConfirm", { version: newer.agent_version })}
          confirmLabel={t("compare.promoteAction")}
          onConfirm={doPromote}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
