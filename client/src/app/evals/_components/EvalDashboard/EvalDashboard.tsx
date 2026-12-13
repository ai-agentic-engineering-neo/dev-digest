/* EvalDashboard — every agent with eval cases (last run, recall trend, three
   metrics, a link to its page), the 20 newest runs across agents, and "Run all
   agents": it starts one run per agent, polls them until every one ends and
   lists the agents that were skipped with the reason. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Skeleton, Sparkline } from "@devdigest/ui";
import { formatPass, formatRate, hasTrend, NO_VALUE, RUN_STATUS_COLOR } from "@/lib/eval-metrics";
import { useEvalDashboard, useEvalRunsPolling, useRunAllEvals } from "@/lib/hooks/evals";
import { RECENT_COLUMNS, SKELETON_ROWS } from "./constants";
import { allRunsEnded, anyPollFailed, lastRunLine, runDate, skipReasonKey } from "./helpers";
import { s } from "./styles";

export function EvalDashboard() {
  const t = useTranslations("eval");
  const dash = useEvalDashboard();
  const runAll = useRunAllEvals();
  const started = runAll.data?.started ?? [];
  const polled = useEvalRunsPolling(started.map((r) => r.id));
  const running = runAll.isPending || (started.length > 0 && !allRunsEnded(polled));
  const pollFailed = anyPollFailed(polled);
  const skipped = runAll.data?.skipped ?? [];

  if (dash.isLoading) {
    return (
      <div style={s.wrap}>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <Skeleton key={i} height={56} />
        ))}
      </div>
    );
  }
  if (dash.isError || !dash.data) {
    return (
      <div style={s.wrap}>
        <ErrorState title={t("dashboard.loadError")} body={dash.error?.message} onRetry={() => dash.refetch()} />
      </div>
    );
  }
  const { agents, recent_runs } = dash.data;

  return (
    <div style={s.wrap}>
      <div style={s.head}>
        <h1 style={s.h1}>{t("dashboard.title")}</h1>
        <div style={s.spacer}>
          <Button kind="primary" icon="Play" disabled={running || agents.length === 0} onClick={() => runAll.mutate()}>
            {running ? t("dashboard.running") : t("dashboard.runAll")}
          </Button>
        </div>
      </div>

      {runAll.error && (
        <p role="alert" style={s.error}>
          {runAll.error.message}
        </p>
      )}

      {pollFailed && (
        <p role="alert" style={s.error}>
          {t("dashboard.pollError")}
        </p>
      )}

      {skipped.length > 0 && (
        <section aria-label={t("dashboard.skippedTitle")}>
          <strong>{t("dashboard.skippedTitle")}</strong>
          <ul style={s.skipped}>
            {skipped.map((k) => (
              <li key={k.agent_id}>{t("dashboard.skippedLine", { name: k.agent_name, reason: t(`dashboard.skip.${skipReasonKey(k.reason)}`) })}</li>
            ))}
          </ul>
        </section>
      )}

      {agents.length === 0 ? (
        <EmptyState icon="FlaskConical" title={t("dashboard.emptyTitle")} body={t("dashboard.emptyBody")} />
      ) : (
        <>
          <section aria-label={t("dashboard.agentsTitle")}>
            <h2 style={s.h2}>{t("dashboard.agentsTitle")}</h2>
            <ul style={s.list}>
              {agents.map((a) => {
                const last = lastRunLine(a);
                const m = a.latest?.metrics ?? null;
                return (
                  <li key={a.agent_id}>
                    <Link href={`/evals/${a.agent_id}`} style={s.row}>
                      <span style={s.name}>{a.name}</span>
                      <Badge mono>
                        {a.provider}/{a.model}
                      </Badge>
                      <span style={s.last}>
                        {last.key === "never" ? t("dashboard.neverRun") : t("dashboard.lastRun", last.values)}
                        {a.latest && (
                          <>
                            {" "}
                            <Badge color={RUN_STATUS_COLOR[a.latest.status]}>{t(`runsTable.status.${a.latest.status}`)}</Badge>
                          </>
                        )}
                      </span>
                      {hasTrend(a.sparkline) && <Sparkline data={a.sparkline} />}
                      <span style={s.metrics}>
                        <span>{t("dashboard.recall", { value: formatRate(m?.recall) })}</span>
                        <span>{t("dashboard.precision", { value: formatRate(m?.precision) })}</span>
                        <span>{t("dashboard.grounding", { value: formatRate(m?.grounding_pass_rate) })}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label={t("dashboard.recentTitle")}>
            <h2 style={s.h2}>{t("dashboard.recentTitle")}</h2>
            <table style={s.table}>
              <thead>
                <tr>
                  {RECENT_COLUMNS.map((c) => (
                    <th key={c} style={s.th}>
                      {t(`dashboard.columns.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recent_runs.map((r) => (
                  <tr key={r.id}>
                    <td style={s.td}>{r.agent_name ?? NO_VALUE}</td>
                    <td style={s.td}>{runDate(r.started_at)}</td>
                    <td style={s.td}>{t("dashboard.version", { version: r.agent_version })}</td>
                    <td style={s.td}>
                      <Badge color={RUN_STATUS_COLOR[r.status]}>{t(`runsTable.status.${r.status}`)}</Badge>
                    </td>
                    <td style={s.td}>{formatRate(r.metrics?.recall)}</td>
                    <td style={s.td}>{formatRate(r.metrics?.precision)}</td>
                    <td style={s.td}>{formatRate(r.metrics?.grounding_pass_rate)}</td>
                    <td style={s.td}>{r.metrics ? formatPass(r.metrics.cases_passed, r.metrics.cases_scored) : NO_VALUE}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
