/* SkillRunsList — "Recent runs" of a skill: start time, frozen host, skill version, model,
   cases passed, recall, precision, cost and status. Every value is rendered as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { SkillEvalRunSummary } from "@devdigest/shared";
import { MetricValue, RunStatusBadge, TruncatedText } from "@/components/eval-metrics";
import { formatCost, formatRunStart } from "../../helpers";
import { s } from "./styles";

export function SkillRunsList({ runs }: { runs: readonly SkillEvalRunSummary[] }) {
  const t = useTranslations("eval");
  if (runs.length === 0) return <div style={s.empty}>{t("skillEvals.noRuns")}</div>;
  return (
    <ul style={s.list} aria-label={t("skillEvals.recentRuns")}>
      {runs.map((r) => (
        <li key={r.id} style={s.row} data-testid={`skill-run-${r.id}`}>
          <span className="tnum" style={s.muted}>
            {formatRunStart(r.started_at)}
          </span>
          <TruncatedText text={r.agent_name} maxWidth={160} />
          {r.host_deleted && <span style={s.muted}>{t("skillEvals.hostDeleted")}</span>}
          <span style={s.muted}>{t("skillEvals.skillVersion", { version: r.skill.version })}</span>
          <TruncatedText text={r.model} mono maxWidth={160} />
          <span className="tnum">
            {t("skillEvals.casesPassed", { passed: r.metrics?.cases_passed ?? 0, total: r.case_count })}
          </span>
          <span className="tnum" style={s.muted}>
            {t("metrics.recall")} <MetricValue value={r.metrics?.recall} />
          </span>
          <span className="tnum" style={s.muted}>
            {t("metrics.precision")} <MetricValue value={r.metrics?.precision} />
          </span>
          <span className="tnum" style={s.muted}>
            {formatCost(r.cost_usd, r.cost_partial)}
          </span>
          <span style={s.spacer} />
          <RunStatusBadge status={r.status} reason={r.reason} />
        </li>
      ))}
    </ul>
  );
}
