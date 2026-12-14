/* RecentRunsList — the latest eval runs across all agents. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { EvalRunSummary } from "@devdigest/shared";
import { MetricBar, RunStatusBadge, TruncatedText } from "@/components/eval-metrics";
import { formatRunTime } from "@/lib/eval-metrics";

export function RecentRunsList({ runs }: { runs: EvalRunSummary[] }) {
  const t = useTranslations("eval");
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: "none", border: "1px solid var(--border)", borderRadius: 9 }}>
      {runs.map((r) => (
        <li
          key={r.id}
          style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 14px", borderBottom: "1px solid var(--border)", fontSize: 13 }}
        >
          <Link href={`/eval/agents/${r.agent_id}`} style={{ minWidth: 140 }}>
            <TruncatedText text={r.agent_name} maxWidth={160} />
          </Link>
          <span className="mono" style={{ color: "var(--text-muted)" }}>
            {formatRunTime(r.started_at)}
          </span>
          <span className="mono">v{r.agent_version}</span>
          <RunStatusBadge status={r.status} reason={r.reason} />
          <MetricBar value={r.metrics?.recall} />
          <MetricBar value={r.metrics?.precision} color="var(--ok)" />
          <MetricBar value={r.metrics?.grounding_pass_rate} color="var(--warn, var(--text-secondary))" />
          <span className="tnum" style={{ marginLeft: "auto" }}>
            {r.metrics ? t("metrics.casesOf", { passed: r.metrics.cases_passed, total: r.metrics.cases_scored }) : "—"}
          </span>
        </li>
      ))}
    </ul>
  );
}
