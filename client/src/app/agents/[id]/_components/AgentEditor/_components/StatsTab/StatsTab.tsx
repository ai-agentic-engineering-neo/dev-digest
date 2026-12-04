/* StatsTab — how an agent performs over the last 30 days: runs, cost, speed,
   accept rate, which skills actually reached its prompts, the findings mix
   (by week × severity and by category) and its latest runs. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { BarRow, CircularScore, Donut, EmptyState, ErrorState, Icon, Skeleton, Sparkline } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useAgentStats } from "@/lib/hooks/agents";
import { formatCostUsd } from "@/lib/format-cost";
import { KpiTile } from "./_components/KpiTile";
import { SeverityBars } from "./_components/SeverityBars";
import { RunHistory } from "./_components/RunHistory";
import { CATEGORY_COLOR, FALLBACK_COLOR, STATS_WINDOW_DAYS, TOP_SKILLS } from "./constants";
import { costDelta, formatDurationSeconds, toPercent } from "./helpers";
import { s } from "./styles";

export function StatsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const { data: st, isLoading, isError, refetch } = useAgentStats(agent.id, STATS_WINDOW_DAYS);

  if (isLoading) {
    return (
      <div style={s.loading}>
        <Skeleton height={110} />
        <Skeleton height={220} />
      </div>
    );
  }
  if (isError || !st) return <ErrorState body={t("stats.loadError")} onRetry={() => refetch()} />;

  if (st.runs === 0 && st.recent_runs.length === 0) {
    return <EmptyState icon="BarChart" title={t("stats.empty.title")} body={t("stats.empty.body")} />;
  }

  const delta = costDelta(st.avg_cost_usd, st.avg_cost_usd_prev);
  const acceptPct = toPercent(st.accept_rate);
  const skills = st.skills_usage.slice(0, TOP_SKILLS);
  const categoryTotal = st.findings_by_category.reduce((n, c) => n + c.count, 0);

  return (
    <div style={s.wrap}>
      <div style={s.kpis}>
        <KpiTile
          label={t("stats.kpi.totalRuns", { days: st.window_days })}
          value={st.runs}
          below={<Sparkline data={st.runs_per_day.map((p) => p.value)} w={120} h={30} />}
        />
        <KpiTile
          label={t("stats.kpi.avgCost")}
          value={formatCostUsd(st.avg_cost_usd)}
          aside={
            delta && (
              <span className="mono" style={s.delta(delta.better)} title={t("stats.kpi.vsPrev", { days: st.window_days })}>
                {delta.text}
              </span>
            )
          }
        />
        <KpiTile
          label={t("stats.kpi.avgDuration")}
          value={formatDurationSeconds(st.avg_latency_ms)}
          unit={st.avg_latency_ms == null ? undefined : "s"}
        />
        <KpiTile
          label={t("stats.kpi.acceptRate")}
          value={acceptPct ?? "—"}
          unit={acceptPct == null ? undefined : "%"}
          corner={acceptPct != null ? <CircularScore score={acceptPct} size={36} /> : undefined}
          below={
            <span style={s.muted}>
              {t("stats.kpi.acceptDetail", { accepted: st.accepted, dismissed: st.dismissed, pending: st.pending })}
            </span>
          }
        />
      </div>

      <section style={s.card}>
        <h3 style={s.cardTitle}>
          <Icon.Sparkles size={13} />
          {t("stats.skills.title")}
        </h3>
        {skills.length === 0 ? (
          <div style={s.muted}>{t("stats.skills.empty")}</div>
        ) : (
          skills.map((sk) => (
            <BarRow
              key={sk.skill_id}
              label={sk.name}
              value={sk.share}
              max={1}
              suffix={`${Math.round(sk.share * 100)}%`}
            />
          ))
        )}
        <div style={s.footnote}>{t("stats.skills.hint")}</div>
      </section>

      <div style={s.twoCol}>
        <section style={s.card}>
          <h3 style={s.cardTitle}>
            <Icon.BarChart size={13} />
            {t("stats.severity.title")}
          </h3>
          <SeverityBars
            weeks={st.findings_by_severity_weekly}
            legend={{
              CRITICAL: t("stats.severity.critical"),
              WARNING: t("stats.severity.warning"),
              SUGGESTION: t("stats.severity.suggestion"),
            }}
          />
        </section>
        <section style={s.card}>
          <h3 style={s.cardTitle}>
            <Icon.Tag size={13} />
            {t("stats.category.title")}
          </h3>
          {categoryTotal === 0 ? (
            <div style={s.muted}>{t("stats.category.empty")}</div>
          ) : (
            <Donut
              valuePrefix=""
              decimals={0}
              segments={st.findings_by_category.map((c) => ({
                label: c.category,
                value: c.count,
                color: CATEGORY_COLOR[c.category] ?? FALLBACK_COLOR,
              }))}
            />
          )}
        </section>
      </div>

      <section>
        <h3 style={s.sectionTitle}>
          <Icon.History size={13} />
          {t("stats.history.title")}
        </h3>
        <RunHistory runs={st.recent_runs} />
      </section>
    </div>
  );
}
