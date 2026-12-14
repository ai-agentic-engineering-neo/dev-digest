/* CompareModal — two runs side by side: metric tiles (old → new, delta), config table,
   dataset warning and a plain-text system prompt diff. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Modal, Button, Skeleton } from "@devdigest/ui";
import type { EvalPromoteResult } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useAgent } from "@/lib/hooks/agents";
import { useEvalCompare, useEvalRun, usePromoteEvalRun } from "@/lib/hooks/eval";
import { formatCost, formatPct } from "@/lib/eval-metrics";
import { configRows, lineDiff, promoteButtons } from "./helpers";
import { DiffView } from "./_components/DiffView";
import { PromoteConfirm } from "./_components/PromoteConfirm";

function Delta({ points, cost }: { points: number | null; cost?: boolean }) {
  const t = useTranslations("eval");
  if (points == null) return <span>—</span>;
  const up = points > 0;
  const text = cost ? `${Math.abs(points).toFixed(2)}` : t("metrics.deltaPoints", { points: Math.abs(points) });
  return <span style={{ color: points === 0 ? "var(--text-muted)" : up === !!cost ? "var(--crit)" : "var(--ok)" }}>{points === 0 ? "=" : `${up ? "▲" : "▼"} ${text}`}</span>;
}

export function CompareModal({
  a,
  b,
  agentId,
  running,
  onClose,
  onPromoted,
}: {
  /** Older run id. */
  a: string;
  /** Newer run id. */
  b: string;
  agentId: string;
  /** An eval run of this agent is in progress. */
  running: boolean;
  onClose: () => void;
  /** Called after a successful promote with the result and the promoted prompt; the parent closes the modal. */
  onPromoted: (result: EvalPromoteResult, prompt: string) => void;
}) {
  const t = useTranslations("eval");
  const cmp = useEvalCompare(a, b);
  const data = cmp.data;
  // The compare payload carries run headers only; the prompts come from the run details.
  const runA = useEvalRun(a);
  const runB = useEvalRun(b);
  const promptA = runA.data?.system_prompt;
  const promptB = runB.data?.system_prompt;
  const agent = useAgent(agentId);
  const promote = usePromoteEvalRun(agentId);
  const [confirmRunId, setConfirmRunId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // The comparison may have been opened long after the agent was last loaded.
  const { refetch: refetchAgent } = agent;
  React.useEffect(() => {
    void refetchAgent();
  }, [refetchAgent]);

  const buttons = promoteButtons({
    older: runA.data,
    newer: runB.data,
    agent: agent.data,
    agentLoading: agent.isLoading || agent.isFetching,
    agentError: agent.isError,
    runsLoading: runA.isLoading || runB.isLoading,
    pending: promote.isPending,
  });
  const confirmRun = confirmRunId === a ? runA.data : confirmRunId === b ? runB.data : undefined;

  const confirm = () => {
    if (!confirmRun || !agent.data) return;
    setError(null);
    promote.mutate(
      { runId: confirmRun.id, expected_agent_version: agent.data.version },
      {
        onSuccess: (result) => onPromoted(result, confirmRun.system_prompt),
        onError: (e) => {
          if (e instanceof ApiError && e.status === 409 && (e.code === "agent_changed" || e.code === "already_current")) {
            setConfirmRunId(null);
            setNotice(e.code === "agent_changed" ? t("compare.promote.agentChanged") : null);
            void refetchAgent();
          } else {
            setError(e instanceof Error ? e.message : String(e));
          }
        },
      },
    );
  };

  const diff = React.useMemo(
    () => (promptA != null && promptB != null ? lineDiff(promptA, promptB) : []),
    [promptA, promptB],
  );

  return (
    <>
    <Modal
      width={860}
      title={data ? t("compare.title", { a: data.a.agent_version, b: data.b.agent_version }) : t("compare.titlePlain")}
      subtitle={t("compare.subtitle")}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button kind="ghost" onClick={onClose}>
            {t("compare.close")}
          </Button>
          {buttons.map((btn) => (
            <Button
              key={btn.runId}
              kind="primary"
              disabled={btn.state !== "enabled"}
              aria-busy={promote.isPending}
              onClick={() => {
                setError(null);
                setNotice(null);
                setConfirmRunId(btn.runId);
              }}
            >
              {btn.state === "current" ? t("compare.promote.current") : t("compare.promote.button", { version: btn.version })}
            </Button>
          ))}
        </div>
      }
    >
      <div style={{ padding: 24, display: "grid", gap: 20 }}>
        {notice && <div role="alert" style={{ fontSize: 13, color: "var(--crit)" }}>{notice}</div>}
        {cmp.isError ? (
          <div role="alert">{cmp.error instanceof Error ? cmp.error.message : String(cmp.error)}</div>
        ) : !data ? (
          <div role="status" aria-label={t("compare.loading")}>
            <Skeleton height={160} />
          </div>
        ) : (
          <>
            {!data.same_dataset && (
              <div role="alert" style={{ padding: "10px 14px", border: "1px solid var(--crit)", borderRadius: 7, fontSize: 13 }}>
                {t("compare.datasetWarning")}
              </div>
            )}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {(
                [
                  ["recall", data.a.metrics?.recall, data.b.metrics?.recall, data.delta.recall],
                  ["precision", data.a.metrics?.precision, data.b.metrics?.precision, data.delta.precision],
                  ["grounding_pass_rate", data.a.metrics?.grounding_pass_rate, data.b.metrics?.grounding_pass_rate, data.delta.grounding_pass_rate],
                ] as const
              ).map(([key, from, to, delta]) => (
                <div key={key} style={{ flex: 1, minWidth: 150, border: "1px solid var(--border)", borderRadius: 9, padding: 14 }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t(`metrics.${key}`)}</div>
                  <div className="tnum" style={{ fontSize: 18, fontWeight: 700 }}>
                    {formatPct(from)} → {formatPct(to)}
                  </div>
                  <Delta points={delta} />
                </div>
              ))}
              <div style={{ flex: 1, minWidth: 150, border: "1px solid var(--border)", borderRadius: 9, padding: 14 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("compare.cost")}</div>
                <div className="tnum" style={{ fontSize: 18, fontWeight: 700 }}>
                  {formatCost(data.a.cost_usd, data.a.cost_partial)} → {formatCost(data.b.cost_usd, data.b.cost_partial)}
                </div>
                <Delta points={data.delta.cost_usd} cost />
              </div>
            </div>
            <table style={{ borderCollapse: "collapse", fontSize: 13 }}>
              <tbody>
                {configRows(data.a, data.b).map((r) => (
                  <tr key={r.key} data-changed={r.changed} style={{ background: r.changed ? "var(--bg-hover)" : undefined, fontWeight: r.changed ? 600 : 400 }}>
                    <th style={{ textAlign: "left", padding: "4px 12px 4px 0", color: "var(--text-muted)" }}>{t(`compare.config.${r.key}`)}</th>
                    <td style={{ padding: "4px 12px" }}>{r.a}</td>
                    <td style={{ padding: "4px 12px" }}>{r.b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{t("compare.promptDiff")}</div>
              <DiffView lines={diff} />
            </div>
          </>
        )}
      </div>
    </Modal>
      {confirmRun && agent.data && (
        <PromoteConfirm
          agent={agent.data}
          run={confirmRun}
          running={running}
          pending={promote.isPending}
          error={error}
          onConfirm={confirm}
          onCancel={() => setConfirmRunId(null)}
        />
      )}
    </>
  );
}
