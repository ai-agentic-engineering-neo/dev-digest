/* AgentEvalView — one agent's eval history: agent and range pickers, Run eval,
   the regression alert, recall / precision / grounding cards with a sparkline,
   a three-line trend chart (with a text summary for screen readers) and the
   runs table. The range is kept in ?days=. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, LineChart, SelectInput, Skeleton } from "@devdigest/ui";
import { MetricStat, RunsTable } from "@/components/eval-runs";
import { summaryCards } from "@/lib/eval-metrics";
import { useAgents } from "@/lib/hooks/agents";
import { useEvalRun, useEvalSummary, useStartSuiteRun } from "@/lib/hooks/evals";
import { CHART_HEIGHT, MIN_TREND_POINTS, RANGE_OPTIONS, TREND_METRICS } from "./constants";
import { parseDays, sparkValues, trendSeries, trendSummary } from "./helpers";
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
  const running = startSuite.isPending || run.data?.status === "running" || (!!runId && run.isLoading);
  const cards = summaryCards(data).slice(0, TREND_METRICS.length);
  const series = trendSeries(data.trend);
  const hasTrend = data.trend.length >= MIN_TREND_POINTS;
  const noCases = data.active_case_count === 0 && data.runs.length === 0;

  return (
    <div style={s.wrap}>
      <Link href="/evals" style={s.back}>
        {t("agentPage.allAgents")}
      </Link>

      <div style={s.head}>
        <div>
          <h1 style={s.h1}>{data.agent.name}</h1>
          <p style={s.subtitle}>{t("agentPage.subtitle", { runs: data.runs.length, cases: data.active_case_count })}</p>
        </div>
        <Badge mono>
          {data.agent.provider}/{data.agent.model}
        </Badge>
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
            {cards.map((c, i) => {
              const m = TREND_METRICS[i]!;
              return (
                <MetricStat
                  key={c.key}
                  label={t(`cards.${m.labelKey}`)}
                  value={c.value}
                  delta={c.delta}
                  trend={sparkValues(data.trend, m.key)}
                />
              );
            })}
          </div>

          <section aria-label={t("agentPage.trendTitle")} style={s.chartBox}>
            <h2 style={s.h2}>{t("agentPage.trendTitle")}</h2>
            {hasTrend ? (
              <>
                <div style={s.legend}>
                  {TREND_METRICS.map((m) => (
                    <span key={m.key} style={s.legendItem(m.color)}>
                      {t(`cards.${m.labelKey}`)}
                    </span>
                  ))}
                </div>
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

          <section aria-label={t("evalsTab.runsHeading")}>
            <h2 style={s.h2}>{t("evalsTab.runsHeading")}</h2>
            <RunsTable agentId={agentId} currentVersion={data.agent.version} runs={data.runs} />
          </section>
        </>
      )}
    </div>
  );
}
