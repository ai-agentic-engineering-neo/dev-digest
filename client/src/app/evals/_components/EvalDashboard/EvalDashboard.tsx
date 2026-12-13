/* EvalDashboard — every agent with eval cases (last run, recall trend, three
   metrics, a link to its page), the 20 newest runs across agents, and "Run all
   agents": it starts one run per agent, polls them until every one ends and
   lists the agents that were skipped with the reason. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Icon, Skeleton, Sparkline } from "@devdigest/ui";
import { MetricBar, SectionTitle } from "@/components/eval-runs";
import {
  formatPass,
  formatRate,
  formatRunTime,
  hasTrend,
  METRIC_COLOR,
  NO_VALUE,
  RUN_STATUS_COLOR,
  scopeTagKey,
} from "@/lib/eval-metrics";
import { useEvalDashboard, useEvalRunsPolling, useRunAllEvals } from "@/lib/hooks/evals";
import { DASHBOARD_METRICS, SKELETON_ROWS } from "./constants";
import { allRunsEnded, anyPollFailed, lastRunLine, skipReasonKey } from "./helpers";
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
        <div>
          <h1 style={s.h1}>{t("dashboard.title")}</h1>
          <p style={s.subtitle}>{t("dashboard.subtitle")}</p>
        </div>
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
          <section aria-label={t("dashboard.agentsTitle")} style={s.section}>
            <SectionTitle icon="Cpu">{t("dashboard.agentsTitle")}</SectionTitle>
            <ul style={s.list}>
              {agents.map((a) => {
                const last = lastRunLine(a);
                const m = a.latest?.metrics ?? null;
                return (
                  <li key={a.agent_id}>
                    <Link href={`/evals/${a.agent_id}`} style={s.card}>
                      <span style={s.iconTile}>
                        <Icon.Cpu size={16} />
                      </span>
                      <span style={s.cardMain}>
                        <span style={s.nameRow}>
                          <span style={s.name}>{a.name}</span>
                          <Badge mono>
                            {a.provider}/{a.model}
                          </Badge>
                        </span>
                        <span style={s.last}>
                          {last.key === "never" ? t("dashboard.neverRun") : t("dashboard.lastRun", last.values)}
                          {a.latest && a.latest.status !== "done" && (
                            <>
                              {" "}
                              <Badge color={RUN_STATUS_COLOR[a.latest.status]}>{t(`runsTable.status.${a.latest.status}`)}</Badge>
                            </>
                          )}
                        </span>
                      </span>
                      {hasTrend(a.sparkline) && <Sparkline data={a.sparkline} />}
                      <span style={s.metrics}>
                        {DASHBOARD_METRICS.map(({ metric, labelKey }) => (
                          <span key={metric} style={s.metric}>
                            <span style={s.metricLabel}>{t(`dashboard.metrics.${labelKey}`)}</span>
                            <span style={s.metricValue(METRIC_COLOR[metric])}>{formatRate(m?.[metric])}</span>
                          </span>
                        ))}
                      </span>
                      <span style={s.chevron}>
                        <Icon.ChevronRight size={16} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label={t("dashboard.recentTitle")} style={s.section}>
            <SectionTitle icon="History">{t("dashboard.recentTitle")}</SectionTitle>
            <ul style={s.runs}>
              {recent_runs.map((r) => {
                const scope = scopeTagKey(r.scope);
                return (
                  <li key={r.id} style={s.runRow}>
                    <span style={s.runAgent}>{r.agent_name ?? NO_VALUE}</span>
                    <span className="mono" style={s.runDate}>
                      {formatRunTime(r.started_at)}
                    </span>
                    <span className="mono" style={s.runVersion}>
                      {t("dashboard.version", { version: r.agent_version })}
                    </span>
                    <span style={s.runTags}>
                      {scope && <Badge>{t(`runsTable.scope.${scope}`)}</Badge>}
                      {r.status !== "done" && <Badge color={RUN_STATUS_COLOR[r.status]}>{t(`runsTable.status.${r.status}`)}</Badge>}
                    </span>
                    {DASHBOARD_METRICS.map(({ metric }) => (
                      <MetricBar key={metric} value={r.metrics?.[metric]} color={METRIC_COLOR[metric]} />
                    ))}
                    <span style={s.runPass}>{r.metrics ? formatPass(r.metrics.cases_passed, r.metrics.cases_scored) : NO_VALUE}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
