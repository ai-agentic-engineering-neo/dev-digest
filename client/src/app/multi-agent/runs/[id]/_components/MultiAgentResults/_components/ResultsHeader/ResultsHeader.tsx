"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { MultiAgentRun, MultiAgentRunListItem } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { configureHref, formatSeconds } from "../../helpers";
import type { ViewMode } from "../../constants";
import { s } from "../../styles";
import { StatusBadge } from "../StatusBadge";
import { EarlierRunsSelect } from "../EarlierRunsSelect";
import { ViewToggle } from "../ViewToggle";

/** PR, agent count, totals, duplicates grouped, view toggle, earlier runs and "Configure run". */
export function ResultsHeader({
  run,
  earlier,
  view,
  onView,
  onSelectRun,
}: {
  run: MultiAgentRun;
  earlier: MultiAgentRunListItem[];
  view: ViewMode;
  onView: (mode: ViewMode) => void;
  onSelectRun: (id: string) => void;
}) {
  const t = useTranslations("runs");
  return (
    <header style={s.header}>
      <div style={s.headerTop}>
        <h1 style={s.h1}>
          {run.pr_number != null && (
            <span className="mono" style={s.prNumber}>
              #{run.pr_number}
            </span>
          )}
          {run.pr_title}
        </h1>
        <StatusBadge status={run.status} />
      </div>
      <div style={s.meta}>
        <span>{t("results.agentsParallel", { count: run.agent_count })}</span>
        <span>{t("results.totalDuration", { seconds: formatSeconds(run.total_duration_ms) })}</span>
        <span>{formatCost(run.total_cost_usd)}</span>
        <span>{t("results.duplicatesGrouped", { count: run.duplicates_grouped })}</span>
        {run.diff_only && (
          <Badge color="var(--warn)" bg="var(--warn-bg)">
            {t("results.diffOnly")}
          </Badge>
        )}
      </div>
      <div style={s.controls}>
        <ViewToggle value={view} onChange={onView} />
        <EarlierRunsSelect runs={earlier} currentId={run.id} onSelect={onSelectRun} />
        <Link href={configureHref(run)} style={s.linkBtn}>
          {t("results.configureRun")}
        </Link>
      </div>
    </header>
  );
}
