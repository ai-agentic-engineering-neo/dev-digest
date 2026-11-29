/* StatsTab — how the agent performs over the last 30 days: KPI tiles, most-used
   skills, findings by category and by severity per week, and the run history
   with links to each trace. One request (GET /agents/:id/stats) feeds every card. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useAgentStats } from "@/lib/hooks/agents";
import { CategoryCard } from "./_components/CategoryCard";
import { RunHistoryTable } from "./_components/RunHistoryTable";
import { SeverityByWeekCard } from "./_components/SeverityByWeekCard";
import { SkillsUsageCard } from "./_components/SkillsUsageCard";
import { StatTiles } from "./_components/StatTiles";
import { SKELETON_TILES } from "./constants";
import { isEmptyStats } from "./helpers";
import { s } from "./styles";

export function StatsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const tr = useTranslations("runs");
  const { data: stats, isLoading, isError, error, refetch } = useAgentStats(agent.id);

  if (isLoading) return <StatsSkeleton />;
  if (isError || !stats) {
    return (
      <ErrorState
        title={t("stats.loadErrorTitle")}
        body={error?.message || t("stats.loadError")}
        onRetry={() => refetch()}
      />
    );
  }
  if (isEmptyStats(stats)) {
    return <EmptyState icon="Activity" title={tr("stats.empty.title")} body={tr("stats.empty.body")} />;
  }

  return (
    <div style={s.wrap} data-testid="stats-tab">
      <StatTiles stats={stats} />
      <div style={s.twoCols}>
        <SkillsUsageCard skills={stats.skills} />
        <CategoryCard items={stats.findings_by_category} />
      </div>
      <SeverityByWeekCard weeks={stats.severity_by_week} />
      <RunHistoryTable runs={stats.recent_runs} agentName={agent.name} />
    </div>
  );
}

function StatsSkeleton() {
  return (
    <div style={s.wrap} data-testid="stats-skeleton" aria-busy="true">
      <div style={s.skeletonTiles}>
        {Array.from({ length: SKELETON_TILES }).map((_, i) => (
          <Skeleton key={i} height={96} />
        ))}
      </div>
      <div style={s.twoCols}>
        <Skeleton height={200} />
        <Skeleton height={200} />
      </div>
      <Skeleton height={220} />
      <Skeleton height={260} />
    </div>
  );
}
