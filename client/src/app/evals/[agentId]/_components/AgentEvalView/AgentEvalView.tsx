/* AgentEvalView — one agent's eval history: agent and range pickers, Run eval,
   the regression alert, recall / precision / grounding cards with a sparkline,
   a three-line trend chart (with a text summary for screen readers) and the
   runs table. The range is kept in ?days=. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Icon, LineChart, SelectInput, Skeleton } from "@devdigest/ui";
import { MetricTile, RunsTable, SectionTitle } from "@/components/eval-runs";
import { hasTrend, isRunActive, METRIC_COLOR, sparklineTrend, summaryCards } from "@/lib/eval-metrics";
import { useAgents } from "@/lib/hooks/agents";
import { useEvalRun, useEvalSummary, useStartSuiteRun } from "@/lib/hooks/evals";
import { CHART_HEIGHT, RANGE_OPTIONS, TREND_METRICS } from "./constants";
import { hasNoCases, metricForCard, parseDays, sparkValues, trendSeries, trendSummary } from "./helpers";
import { s } from "./styles";

export function AgentEvalView({ agentId }: { agentId: string }) {
  const t = useTranslations("eval");
  const router = useRouter();
  const search = useSearchParams();
  const days = parseDays(search.get("days"));
  const summary = useEvalSummary(agentId, days);
  const agents = useAgents();
  const startSuite = useStartSuiteRun(agentId);
  const [runId, setRunId] = React.useState<string | null>(null);
  const run = useEvalRun(runId, { poll: true });

  if (summary.isLoading) {
    return (
      <div style={s.wrap}>
        <Skeleton height={28} width={280} />
        <Skeleton height={110} />
        <Skeleton height={220} />
      </div>
    );
  }
  if (summary.isError || !summary.data) {
    return (
      <div style={s.wrap}>
        <ErrorState title={t("agentPage.loadError")} body={summary.error?.message} onRetry={() => summary.refetch()} />
      </div>
    );
  }

  const data = summary.data;
  const running = startSuite.isPending || isRunActive(run.data) || (!!runId && run.isLoading);
  const cards = summaryCards(data);
  const series = trendSeries(data.trend);
  const showTrend = hasTrend(data.trend);
  const noCases = hasNoCases(data);

  return (
    <div style={s.wrap}>
      <Link href="/evals" style={s.back}>
        {t("agentPage.allAgents")}
      </Link>

      <div style={s.head}>
        <div>
          <div style={s.titleRow}>
            <h1 style={s.h1}>{data.agent.name}</h1>
            <Badge mono>
              {data.agent.provider}/{data.agent.model}
            </Badge>
          </div>
          <p style={s.subtitle}>{t("agentPage.subtitle", { runs: data.runs.length, cases: data.active_case_count })}</p>
        </div>
        <div style={s.controls}>
          <div style={s.selectWrap}>
            <SelectInput
              mono={false}
              aria-label={t("agentPage.agentSelect")}
              value={agentId}
              onChange={(id) => router.push(`/evals/${id}`)}
              options={(agents.data ?? [{ id: agentId, name: data.agent.name }]).map((a) => ({ value: a.id, label: a.name }))}
            />
          </div>
          <div style={s.rangeWrap}>
            <SelectInput
              mono={false}
              aria-label={t("agentPage.rangeSelect")}
              value={String(days)}
              onChange={(v) => router.replace(`/evals/${agentId}?days=${v}`)}
              options={RANGE_OPTIONS.map((d) => ({ value: String(d), label: t("agentPage.range", { days: d }) }))}
            />
          </div>
          <Button
            kind="primary"
            icon="Play"
            disabled={data.active_case_count === 0 || running}
            onClick={() => startSuite.mutate(undefined, { onSuccess: (r) => setRunId(r.id) })}
          >
            {running ? t("agentPage.running") : t("agentPage.runEval")}
          </Button>
        </div>
      </div>

      {startSuite.error && (
        <p role="alert" style={s.error}>
          {startSuite.error.message}
        </p>
      )}

      {data.alert && (
        <div role="alert" style={s.alert}>
          <span style={s.alertIcon}>
            <Icon.AlertTriangle size={16} />
          </span>
          {t("alert.dipped", {
            metric: t(`alert.metrics.${data.alert.metric}`),
            points: data.alert.drop_points,
            version: data.alert.agent_version,
          })}
        </div>
      )}

      {noCases ? (
        <p style={s.muted}>
          {t("agentPage.noCases")}{" "}
          <Link href={`/agents/${agentId}?tab=evals`} style={s.link}>
            {t("agentPage.addCases")}
          </Link>
        </p>
      ) : (
        <>
          <div style={s.cards}>
            {cards.map((c) => {
              const m = metricForCard(c.key);
              if (!m) return null;
              return (
                <MetricTile
                  key={c.key}
                  label={t(`agentPage.metrics.${m.labelKey}`)}
                  value={c.value}
                  color={METRIC_COLOR[m.key]}
                  delta={c.delta}
                  sparkline={sparklineTrend(sparkValues(data.trend, m.key))}
                />
              );
            })}
          </div>

          <section aria-label={t("agentPage.trendTitle")} style={s.chartBox}>
            <SectionTitle
              icon="TrendingUp"
              right={
                showTrend && (
                  <div style={s.legend}>
                    {TREND_METRICS.map((m) => (
                      <span key={m.key} style={s.legendItem}>
                        <span style={s.legendSwatch(m.color)} />
                        {t(`agentPage.legend.${m.labelKey}`)}
                      </span>
                    ))}
                  </div>
                )
              }
            >
              {t("agentPage.trendTitle")}
            </SectionTitle>
            {showTrend ? (
              <>
                <LineChart
                  h={CHART_HEIGHT}
                  yMin={0}
                  yMax={1}
                  series={TREND_METRICS.map((m) => ({ name: t(`cards.${m.labelKey}`), color: m.color, data: series[m.key] }))}
                />
                <ul style={s.srOnly}>
                  {trendSummary(data.trend).map((l) => (
                    <li key={l.labelKey}>{t("agentPage.trendLine", { metric: t(`cards.${l.labelKey}`), first: l.first, last: l.last })}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p style={s.muted}>{t("agentPage.trendEmpty")}</p>
            )}
          </section>

          <section aria-label={t("runsTable.title")}>
            <RunsTable agentId={agentId} currentVersion={data.agent.version} runs={data.runs} title={t("runsTable.title")} />
          </section>
        </>
      )}
    </div>
  );
}
