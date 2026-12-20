/* AgentColumnCard — one agent's column in the Columns view: header (name,
   status, duration · cost, score), a body by status, and a footer with
   "View trace" and the findings count. */
"use client";
import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, ProgressBar } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import { SEV_COLOR, SEV_COLOR_FALLBACK } from "@/lib/severity";
import { agentPalette } from "../../../helpers";
import { RUNNING_PLACEHOLDER_PCT, SCORE_TONE_COLOR } from "../../constants";
import { canViewTrace, columnFindings, findingLocation, scoreTone, statsParts } from "../../helpers";
import { s } from "./styles";

export function AgentColumnCard({
  column,
  position,
  onViewTrace,
  onShowMore,
}: {
  column: AgentColumn;
  position: number;
  onViewTrace: (column: AgentColumn) => void;
  /** "+N more": open this agent in the Tabs view. */
  onShowMore: (column: AgentColumn) => void;
}) {
  const t = useTranslations("runs");
  const { color, icon } = agentPalette(position);
  const AgentIcon = Icon[icon];
  const tone = scoreTone(column.score);
  const stats = statsParts(column.duration_ms, column.cost_usd);
  const { shown, more } = columnFindings(column.findings);

  return (
    <div style={s.card(color)} data-testid={`column-${column.agent_id}`}>
      <div>
        <div style={s.head}>
          <AgentIcon size={15} style={{ color }} />
          <span style={s.name}>{column.agent_name}</span>
          {tone && column.score != null && <span style={s.score(SCORE_TONE_COLOR[tone])}>{column.score}</span>}
        </div>
        <div style={s.sub}>
          <span>{t(`page.status.${column.status}`)}</span>
          {stats && <span>{t("page.estimate", stats)}</span>}
        </div>
      </div>

      <div style={s.body}>
        {column.status === "running" && (
          <>
            <span style={s.muted}>{t("page.status.running")}</span>
            <ProgressBar value={RUNNING_PLACEHOLDER_PCT} />
          </>
        )}
        {column.status === "failed" && <span style={s.error}>{column.error ?? t("page.status.failed")}</span>}
        {column.status === "cancelled" && <span style={s.muted}>{t("page.status.cancelled")}</span>}
        {column.status === "deleted" && <span style={s.muted}>{t("page.status.deleted")}</span>}
        {column.status === "done" && shown.length === 0 && <span style={s.muted}>{t("page.noFindings")}</span>}
        {column.status === "done" &&
          shown.map((f) => (
            <div key={f.id} style={s.finding}>
              <Icon.AlertOctagon size={13} style={{ color: SEV_COLOR[f.severity] ?? SEV_COLOR_FALLBACK, flexShrink: 0 }} />
              <span style={s.findingText}>
                <span>{f.title}</span>
                <span className="mono" style={s.location}>
                  {findingLocation(f)}
                </span>
              </span>
            </div>
          ))}
        {more > 0 && (
          <Button kind="ghost" size="sm" style={s.more} onClick={() => onShowMore(column)}>
            {t("page.moreFindings", { count: more })}
          </Button>
        )}
      </div>

      <div style={s.footer}>
        {canViewTrace(column) ? (
          <Button kind="ghost" size="sm" onClick={() => onViewTrace(column)}>
            {t("page.viewTrace")}
          </Button>
        ) : (
          <span />
        )}
        <span>{t("page.findingsCount", { count: column.findings.length })}</span>
      </div>
    </div>
  );
}
