/* RunsTable — runs of one agent with selection (for Compare) and cursor paging. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Checkbox } from "@devdigest/ui";
import type { EvalRunSummary } from "@devdigest/shared";
import { MetricBar, RunStatusBadge } from "@/components/eval-metrics";
import { formatCost, formatRunTime, isFinished } from "@/lib/eval-metrics";

const SR_ONLY: React.CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" };
const cell: React.CSSProperties = { padding: "8px 10px", textAlign: "left", fontSize: 13, whiteSpace: "nowrap" };

export function RunsTable({
  runs,
  selected,
  onToggle,
  canCompare,
  onCompare,
  nextCursor,
  onNext,
  onFirstPage,
  hasCursor,
}: {
  runs: EvalRunSummary[];
  selected: string[];
  onToggle: (id: string) => void;
  canCompare: boolean;
  onCompare: () => void;
  nextCursor: string | null;
  onNext: (cursor: string) => void;
  onFirstPage: () => void;
  hasCursor: boolean;
}) {
  const t = useTranslations("eval");
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{t("agentDetail.selected", { count: selected.length })}</span>
        <Button size="sm" kind="secondary" disabled={!canCompare} onClick={onCompare}>
          {t("agentDetail.compare")}
        </Button>
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: "var(--text-muted)" }}>
            <th style={cell} />
            {(["ranAt", "version", "dataset", "status", "recall", "precision", "grounding", "pass", "cost"] as const).map((k) => (
              <th key={k} style={cell}>
                {t(`agentDetail.columns.${k}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} style={{ borderTop: "1px solid var(--border)" }}>
              <td style={cell}>
                <Checkbox
                  checked={selected.includes(r.id)}
                  onChange={() => onToggle(r.id)}
                  label={<span style={SR_ONLY}>{t("agentDetail.select", { time: formatRunTime(r.started_at) })}</span>}
                />
              </td>
              <td style={cell} className="mono">{formatRunTime(r.started_at)}</td>
              <td style={cell} className="mono">v{r.agent_version}</td>
              <td style={cell} className="mono">#{r.dataset_version}</td>
              <td style={cell}><RunStatusBadge status={r.status} reason={r.reason} /></td>
              <td style={cell}><MetricBar value={r.metrics?.recall} /></td>
              <td style={cell}><MetricBar value={r.metrics?.precision} color="var(--ok)" /></td>
              <td style={cell}><MetricBar value={r.metrics?.grounding_pass_rate} color="#d9a441" /></td>
              <td style={cell} className="tnum">
                {r.metrics && isFinished(r) ? t("metrics.casesOf", { passed: r.metrics.cases_passed, total: r.metrics.cases_scored }) : "—"}
              </td>
              <td style={cell} className="tnum">{formatCost(r.cost_usd, r.cost_partial)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
        {hasCursor && (
          <Button size="sm" kind="ghost" onClick={onFirstPage}>
            {t("agentDetail.newest")}
          </Button>
        )}
        {nextCursor && (
          <Button size="sm" kind="ghost" onClick={() => onNext(nextCursor)}>
            {t("agentDetail.older")}
          </Button>
        )}
      </div>
    </div>
  );
}
