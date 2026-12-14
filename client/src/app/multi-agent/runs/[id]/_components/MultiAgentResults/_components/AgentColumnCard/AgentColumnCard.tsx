"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, CircularScore, SeverityBadge, type Severity } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { fileLine, formatSeconds, isLiveStatus } from "../../helpers";
import { s } from "../../styles";
import { StatusBadge } from "../StatusBadge";
import { AlsoFoundByChip } from "../AlsoFoundByChip";

export interface AgentColumnCardProps {
  column: AgentColumn;
  /** Newest live-log line of this run (from its event stream). */
  lastLine: string | null;
  /** Seconds since the run started; null while queued. */
  elapsed: number | null;
  alsoFound: Record<string, string[]>;
  onViewTrace: (runId: string) => void;
  onCancel: (runId: string) => void;
}

/** One agent's column: status, numbers, live line or error, and its finding cards. */
export function AgentColumnCard({ column: c, lastLine, elapsed, alsoFound, onViewTrace, onCancel }: AgentColumnCardProps) {
  const t = useTranslations("runs");
  const live = isLiveStatus(c.status);
  const seconds = live ? (elapsed === null ? "—" : String(elapsed)) : formatSeconds(c.duration_ms);

  return (
    <section style={s.column} aria-label={c.agent_name}>
      <div style={s.colHead}>
        <span style={s.agentName}>{c.agent_name}</span>
        <StatusBadge status={c.status} />
      </div>

      <div style={s.stats}>
        <span>{t("results.duration", { seconds })}</span>
        <span>{formatCost(c.cost_usd)}</span>
        {c.status === "done" && c.score != null ? (
          <CircularScore score={c.score} size={30} stroke={3} />
        ) : (
          <span>
            {t("results.score")} {t("results.noScore")}
          </span>
        )}
      </div>

      {c.status === "queued" && <div style={s.note}>{t("results.waiting")}</div>}
      {c.status === "running" && <div style={s.liveLine}>{lastLine ?? t("results.starting")}</div>}
      {c.status === "failed" && c.error && <div style={s.error}>{c.error}</div>}

      {c.status === "done" && (
        <>
          <div style={s.note}>{t("column.findingsCount", { count: c.findings.length })}</div>
          {c.findings.length === 0 && <div style={s.note}>{t("column.noFindings")}</div>}
          {c.findings.map((f) => (
            <div key={f.id} style={s.findingRow}>
              <SeverityBadge severity={f.severity as Severity} compact />
              <span style={s.findingTitle}>{f.title}</span>
              <span className="mono" style={s.findingLoc}>
                {fileLine(f)}
              </span>
              <AlsoFoundByChip names={alsoFound[f.id]} />
            </div>
          ))}
        </>
      )}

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
    </section>
  );
}
