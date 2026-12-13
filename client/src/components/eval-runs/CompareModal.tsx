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
import { CompareTile } from "./CompareTile";
import { COMPARE_METRICS, COMPARE_TILES, COMPARE_WIDTH } from "./constants";
import { canPromote, compareRows, flippedCases, orderOldNew } from "./helpers";
import { SectionTitle } from "./SectionTitle";
import { s } from "./styles";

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
  const rowOf = (metric: string) => rows.find((r) => r.metric === metric)!;
  const invalid = rowOf("invalid_citations");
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
        title={t("compare.title", { from: older.agent_version, to: newer.agent_version })}
        subtitle={t("compare.subtitle", { model: newer.model, cases: newer.dataset_version })}
        onClose={onClose}
        footer={
          <div style={s.footer}>
            <Button kind="secondary" onClick={onClose}>
              {t("compare.close")}
            </Button>
            {offerPromote && (
              <Button kind="primary" icon="GitBranch" disabled={promote.isPending} onClick={() => setConfirming(true)}>
                {t("compare.promote", { version: newer.agent_version })}
              </Button>
            )}
          </div>
        }
      >
        <div style={s.modalBody}>
          {older.dataset_version !== newer.dataset_version && (
            <div role="note" style={s.warn}>
              {t("compare.differentDatasets")}
            </div>
          )}

          <div style={s.compareTiles}>
            {COMPARE_TILES.map((c) => {
              const r = rowOf(c.metric);
              return (
                <CompareTile
                  key={c.metric}
                  label={t(`compare.metrics.${c.labelKey}`)}
                  oldText={r.oldText}
                  newText={r.newText}
                  color={c.color}
                  change={r.change}
                  verdict={r.verdict}
                  verdictText={r.verdict && r.verdict !== "same" ? t(`common.${r.verdict}`) : undefined}
                  sub={
                    c.metric === "grounding_pass_rate"
                      ? t("compare.invalidSub", {
                          change: invalid.change ?? invalid.newText,
                          verdict: invalid.verdict && invalid.verdict !== "same" ? t(`common.${invalid.verdict}`) : t("common.same"),
                        })
                      : undefined
                  }
                />
              );
            })}
          </div>

          {loading && <Skeleton height={120} />}

          {(oldDetail.isError || newDetail.isError) && (
            <p role="alert" style={s.error}>
              {t("compare.loadError")}
            </p>
          )}

          {oldDetail.data && newDetail.data && (
            <>
              <section style={s.section}>
                <SectionTitle icon="Activity">{t("compare.flipped")}</SectionTitle>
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
              <section style={s.section}>
                <SectionTitle
                  icon="FileText"
                  right={
                    <div style={s.diffLegend}>
                      <span>
                        <span style={s.swatch("var(--crit)")} />
                        {t("compare.legendOld", { version: older.agent_version })}
                      </span>
                      <span>
                        <span style={s.swatch("var(--ok)")} />
                        {t("compare.legendNew", { version: newer.agent_version })}
                      </span>
                    </div>
                  }
                >
                  {t("compare.promptDiff")}
                </SectionTitle>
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
