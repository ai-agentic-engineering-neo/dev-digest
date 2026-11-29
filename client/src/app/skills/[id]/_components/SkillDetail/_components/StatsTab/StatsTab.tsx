"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Card, CircularScore, Donut, EmptyState, ErrorState, Icon, SectionLabel, Skeleton } from "@devdigest/ui";
import { useSkillStats } from "@/lib/hooks/skills";
import { ACCEPT_RING, CATEGORY_COLORS, DONUT_SIZE, FALLBACK_CATEGORY_COLOR } from "./constants";
import { percentParts } from "./helpers";
import { s } from "./styles";

interface Tile {
  key: string;
  label: string;
  value: string;
  suffix?: string;
  note?: string;
  /** 0..100, drawn as a score ring. */
  ring?: number;
}

export function StatsTab({ skillId }: { skillId: string }) {
  const t = useTranslations("skills");
  const { data: stats, isLoading, refetch } = useSkillStats(skillId);

  if (isLoading) {
    return (
      <div style={s.loading}>
        <Skeleton height={96} />
        <Skeleton height={160} />
      </div>
    );
  }
  // A failed background refetch keeps the cached numbers on screen.
  if (!stats) {
    return <ErrorState body={t("stats.loadError")} onRetry={() => void refetch()} />;
  }
  if (stats.used_by.length === 0) {
    return <EmptyState icon="BarChart" title={t("stats.empty.title")} body={t("stats.empty.body")} />;
  }

  const pull = percentParts(stats.pull_rate);
  const accept = percentParts(stats.accept_rate);
  const tiles: Tile[] = [
    {
      key: "usedBy",
      label: t("stats.usedBy"),
      value: String(stats.used_by.length),
      suffix: ` ${t("stats.usedByUnit", { count: stats.used_by.length })}`,
    },
    {
      key: "pullRate",
      label: t("stats.pullRate"),
      value: pull.value,
      suffix: pull.suffix,
    },
    {
      key: "acceptRate",
      label: t("stats.acceptRate"),
      value: accept.value,
      suffix: accept.suffix,
      ring: accept.score,
    },
    {
      key: "findings",
      label: t("stats.findings"),
      value: String(stats.findings_30d),
      note: t("stats.inRuns"),
    },
  ];

  return (
    <div>
      <div style={s.tiles}>
        {tiles.map((tile) => (
          <div key={tile.key} role="group" aria-label={tile.label} style={s.tile}>
            <div style={s.tileHead}>
              <span style={s.tileLabel}>{tile.label}</span>
              {tile.ring !== undefined && (
                // Decorative: the same number is the tile's value.
                <div aria-hidden="true">
                  <CircularScore score={tile.ring} {...ACCEPT_RING} />
                </div>
              )}
            </div>
            <div style={s.tileBody}>
              <span className="tnum" style={s.tileValue}>
                {tile.value}
                {tile.suffix && <span style={s.tileSuffix}>{tile.suffix}</span>}
              </span>
            </div>
            {tile.note && <div style={s.tileNote}>{tile.note}</div>}
          </div>
        ))}
      </div>

      <div style={s.cards}>
        <Card>
          <SectionLabel icon="Cpu">{t("stats.agentsTitle")}</SectionLabel>
          <ul style={s.agents}>
            {stats.used_by.map((agent) => (
              <li key={agent.id} style={s.agentRow}>
                <span style={s.agentIcon}>
                  <Icon.Cpu size={12} />
                </span>
                <span style={s.agentName}>{agent.name}</span>
                <Link
                  href={`/agents/${agent.id}?tab=skills`}
                  aria-label={t("stats.openAgent", { name: agent.name })}
                  className="mono dd-mono-link"
                >
                  {t("stats.open")}
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <SectionLabel icon="Tag">{t("stats.categoryTitle")}</SectionLabel>
          <p style={s.caption}>{t("stats.inRuns")}</p>
          {stats.findings_by_category.length === 0 ? (
            <p style={s.empty}>{t("stats.noFindings")}</p>
          ) : (
            <div style={s.donut}>
              <Donut
                size={DONUT_SIZE}
                formatValue={(count) => String(count)}
                segments={stats.findings_by_category.map((c) => ({
                  label: c.category,
                  value: c.count,
                  color: CATEGORY_COLORS[c.category] ?? FALLBACK_CATEGORY_COLOR,
                }))}
              />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
