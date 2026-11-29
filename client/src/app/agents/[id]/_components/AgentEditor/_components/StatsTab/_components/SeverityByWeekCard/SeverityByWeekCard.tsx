/* SeverityByWeekCard — "Findings by severity": the last 6 ISO weeks (current
   week last) as stacked bars w1…w6, critical at the bottom. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Card, SEV, SectionLabel, StackedBars, type StackedColumn } from "@devdigest/ui";
import type { AgentStats } from "@devdigest/shared";
import { card } from "../../styles";

export function SeverityByWeekCard({ weeks }: { weeks: AgentStats["severity_by_week"] }) {
  const t = useTranslations("agents");
  const series = [
    { key: "critical", label: t("stats.severity.critical"), color: SEV.CRITICAL.c },
    { key: "warning", label: t("stats.severity.warning"), color: SEV.WARNING.c },
    { key: "suggestion", label: t("stats.severity.suggestion"), color: SEV.SUGGESTION.c },
  ] as const;
  const columns: StackedColumn[] = weeks.map((w, i) => ({
    label: t("stats.severity.week", { n: i + 1 }),
    title: t("stats.severity.weekTitle", { date: w.week_start }),
    segments: series.map((sr) => ({ label: sr.label, value: w[sr.key], color: sr.color })),
  }));
  const total = weeks.reduce((sum, w) => sum + w.critical + w.warning + w.suggestion, 0);

  return (
    <Card style={card.root}>
      <div data-testid="stats-severity">
        <SectionLabel icon="BarChart">{t("stats.severity.title")}</SectionLabel>
        {total === 0 ? (
          <p style={card.empty}>{t("stats.severity.empty")}</p>
        ) : (
          <StackedBars
            columns={columns}
            legend={series.map((sr) => ({ label: sr.label, color: sr.color }))}
            height={150}
            barWidth={36}
          />
        )}
      </div>
    </Card>
  );
}
