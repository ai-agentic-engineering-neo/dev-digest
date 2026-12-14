"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, CircularScore } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { formatSeconds, isLiveStatus } from "../../helpers";
import { s } from "../../styles";
import { StatusBadge } from "../StatusBadge";

/** Tabs mode: score, summary, trace link, duration and cost of one agent. */
export function AgentSummaryCard({
  column: c,
  elapsed,
  lastLine,
  onViewTrace,
  onCancel,
}: {
  column: AgentColumn;
  elapsed: number | null;
  lastLine: string | null;
  onViewTrace: (runId: string) => void;
  onCancel: (runId: string) => void;
}) {
  const t = useTranslations("runs");
  const live = isLiveStatus(c.status);
  const seconds = live ? (elapsed === null ? "—" : String(elapsed)) : formatSeconds(c.duration_ms);
  return (
    <div style={s.summaryCard}>
      <div style={s.colHead}>
        <span style={s.agentName}>{c.agent_name}</span>
        <StatusBadge status={c.status} />
      </div>
      <div style={s.stats}>
        {c.status === "done" && c.score != null ? (
          <CircularScore score={c.score} size={36} stroke={3} />
        ) : (
          <span>
            {t("results.score")} {t("results.noScore")}
          </span>
        )}
        <span>{t("results.duration", { seconds })}</span>
        <span>{formatCost(c.cost_usd)}</span>
      </div>
      {c.status === "queued" && <div style={s.note}>{t("results.waiting")}</div>}
      {c.status === "running" && <div style={s.liveLine}>{lastLine ?? t("results.starting")}</div>}
      {c.status === "failed" && c.error && <div style={s.error}>{c.error}</div>}
      {c.status === "done" && <div style={s.summaryText}>{c.summary || t("tabs.noSummary")}</div>}
      <div style={s.colActions}>
        {live && (
          <Button kind="danger" size="sm" icon="X" onClick={() => onCancel(c.run_id)}>
            {t("results.cancel")}
          </Button>
        )}
        <Button kind="ghost" size="sm" icon="FileText" onClick={() => onViewTrace(c.run_id)}>
          {t("viewTrace")}
        </Button>
      </div>
    </div>
  );
}
