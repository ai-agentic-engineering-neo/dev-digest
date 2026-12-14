/* AgentEvalCard — one agent on the Eval Dashboard: last run, sparkline, three metrics, link to its detail. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Icon, Sparkline } from "@devdigest/ui";
import type { EvalDashboard } from "@devdigest/shared";
import { MetricValue, RunStatusBadge } from "@/components/eval-metrics";
import { formatRunTime } from "@/lib/eval-metrics";

type AgentRow = EvalDashboard["agents"][number];

export function AgentEvalCard({ agent }: { agent: AgentRow }) {
  const t = useTranslations("eval");
  const { latest } = agent;
  const spark = agent.sparkline.map((p) => p.recall).filter((v): v is number => v != null);
  return (
    <Link
      href={`/eval/agents/${agent.agent_id}`}
      style={{
        display: "grid",
        gap: 10,
        padding: 16,
        border: "1px solid var(--border)",
        borderRadius: 9,
        background: "var(--bg-elevated)",
        color: "inherit",
        textDecoration: "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <strong>{agent.name}</strong>
        <Badge mono>{agent.model}</Badge>
        {agent.running_run_id && <RunStatusBadge status="running" />}
        <span style={{ flex: 1 }} />
        <Icon.ChevronRight size={16} />
      </div>
      {latest?.metrics ? (
        <>
          <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
            {t("dashboard.lastRun", {
              version: latest.agent_version,
              time: formatRunTime(latest.started_at),
              passed: latest.metrics.cases_passed,
              total: latest.metrics.cases_scored,
            })}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 13 }}>
            {spark.length > 1 && <Sparkline data={spark} w={80} h={24} />}
            <span>
              {t("dashboard.recallShort")} <MetricValue value={latest.metrics.recall} />
            </span>
            <span>
              {t("dashboard.precisionShort")} <MetricValue value={latest.metrics.precision} />
            </span>
            <span>
              {t("dashboard.groundingShort")} <MetricValue value={latest.metrics.grounding_pass_rate} />
            </span>
          </div>
        </>
      ) : (
        <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{t("dashboard.noRuns")}</div>
      )}
    </Link>
  );
}
