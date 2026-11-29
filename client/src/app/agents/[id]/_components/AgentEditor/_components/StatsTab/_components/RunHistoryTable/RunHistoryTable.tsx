/* RunHistoryTable — the agent's newest runs (regardless of the stats window):
   timestamp, PR link, tokens, cost, findings, source, a failed marker, and
   View trace, which opens the shared RunTraceDrawer. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, Card, SectionLabel } from "@devdigest/ui";
import type { AgentRunSummary } from "@devdigest/shared";
import { RunTraceDrawer } from "@/components/runs/RunTraceDrawer";
import { formatCost } from "@/lib/format-cost";
import { formatRunTime, formatTokens, NO_VALUE } from "../../helpers";
import { card } from "../../styles";
import { s } from "./styles";

export function RunHistoryTable({ runs, agentName }: { runs: AgentRunSummary[]; agentName?: string }) {
  const t = useTranslations("agents");
  const tr = useTranslations("runs");
  const [traceRun, setTraceRun] = React.useState<AgentRunSummary | null>(null);

  return (
    <Card style={card.root}>
      <div data-testid="stats-run-history">
        <SectionLabel icon="History">{t("stats.history.title")}</SectionLabel>
        {runs.length === 0 ? (
          <p style={card.empty}>{t("stats.history.empty")}</p>
        ) : (
          <div style={s.scroll}>
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>{t("stats.history.timestamp")}</th>
                  <th style={s.th}>{t("stats.history.pr")}</th>
                  <th style={{ ...s.th, ...s.thNum }}>{t("stats.history.tokens")}</th>
                  <th style={{ ...s.th, ...s.thNum }}>{t("stats.history.cost")}</th>
                  <th style={{ ...s.th, ...s.thNum }}>{t("stats.history.findings")}</th>
                  <th style={s.th}>{t("stats.history.source")}</th>
                  <th style={s.th}>
                    <span style={s.srOnly}>
                      {t("stats.history.actions")}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.run_id} data-testid="stats-run-row" data-run-id={run.run_id}>
                    <td style={s.td} className="mono">
                      <span style={s.timestamp}>
                        {formatRunTime(run.ran_at)}
                        {run.status === "failed" && (
                          <Badge color="var(--crit)" bg="var(--crit-bg)" icon="XCircle">
                            {t("stats.history.failed")}
                          </Badge>
                        )}
                      </span>
                    </td>
                    <td style={s.td} className="mono">
                      {run.pr_number == null ? (
                        NO_VALUE
                      ) : run.repo_id ? (
                        <Link href={`/repos/${run.repo_id}/pulls/${run.pr_number}`} style={s.prLink}>
                          {t("stats.history.prLink", { number: run.pr_number })}
                        </Link>
                      ) : (
                        t("stats.history.prLink", { number: run.pr_number })
                      )}
                    </td>
                    <td style={{ ...s.td, ...s.tdNum }} className="mono tnum">
                      {formatTokens(run.tokens)}
                    </td>
                    <td style={{ ...s.td, ...s.tdNum }} className="mono tnum">
                      {formatCost(run.cost_usd)}
                    </td>
                    <td style={{ ...s.td, ...s.tdNum }} className="tnum">
                      {run.findings ?? NO_VALUE}
                    </td>
                    <td style={s.td}>
                      <Badge mono color={run.source === "ci" ? "var(--accent-text)" : "var(--text-secondary)"}>
                        {run.source === "ci" ? t("stats.history.sourceCi") : t("stats.history.sourceLocal")}
                      </Badge>
                    </td>
                    <td style={{ ...s.td, ...s.actions }}>
                      <Button kind="ghost" size="sm" icon="Eye" onClick={() => setTraceRun(run)}>
                        {tr("viewTrace")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {traceRun && (
        <RunTraceDrawer
          runId={traceRun.run_id}
          agentName={agentName}
          prNumber={traceRun.pr_number}
          onClose={() => setTraceRun(null)}
        />
      )}
    </Card>
  );
}
