/* StatTiles — the Stats tab's KPI row: total runs (30d) with a daily sparkline,
   avg cost / run with the delta vs the previous 30 days (lower is better), avg
   duration, and accept rate with a tone-coloured ring. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CircularScore, MetricCard } from "@devdigest/ui";
import type { AgentStats } from "@devdigest/shared";
import { formatCost } from "@/lib/format-cost";
import { ACCEPT_TONE_COLOR } from "../../constants";
import { acceptTone, formatCostDelta, formatDuration, formatPct, NO_VALUE, toPct } from "../../helpers";
import { s } from "./styles";

type TileStats = Pick<
  AgentStats,
  "runs_30d" | "runs_by_day" | "avg_cost_usd" | "avg_cost_delta_usd" | "avg_duration_ms" | "accept_rate"
>;

export function StatTiles({ stats }: { stats: TileStats }) {
  const t = useTranslations("agents");
  const tr = useTranslations("runs");
  const trend = stats.runs_by_day.map((p) => p.value);
  const tone = acceptTone(stats.accept_rate);

  return (
    <div style={s.row} data-testid="stats-tiles">
      <MetricCard
        label={t("stats.tiles.totalRuns")}
        value={stats.runs_30d}
        trend={trend.length > 1 ? trend : undefined}
      />
      <MetricCard
        label={tr("stats.metric.avgCostPerRun")}
        value={formatCost(stats.avg_cost_usd)}
        delta={stats.avg_cost_delta_usd ?? undefined}
        deltaGood="down"
        formatDelta={formatCostDelta}
      />
      <MetricCard label={t("stats.tiles.avgDuration")} value={formatDuration(stats.avg_duration_ms)} />
      <MetricCard
        label={tr("stats.metric.acceptRate")}
        value={
          stats.accept_rate == null || tone == null ? (
            NO_VALUE
          ) : (
            <span style={s.rateValue}>
              {formatPct(stats.accept_rate)}
              <span data-testid="accept-rate-ring" data-tone={tone} style={s.ring}>
                <CircularScore
                  score={toPct(stats.accept_rate)}
                  size={28}
                  stroke={4}
                  color={ACCEPT_TONE_COLOR[tone]}
                  showValue={false}
                />
              </span>
            </span>
          )
        }
      />
    </div>
  );
}
