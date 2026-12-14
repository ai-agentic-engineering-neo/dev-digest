/* TrendChart — one point per finished run (recall / precision / grounding). Built on Recharts
   directly (not @devdigest/ui LineChart) because it needs gaps for missing values, a rich
   tooltip and dataset-change markers. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EvalTrendPoint } from "@devdigest/shared";
import { formatCost, formatPct, formatRunTime } from "@/lib/eval-metrics";
import { datasetChangeIndexes, trendRows, type TrendRow } from "./helpers";

function PointTooltip({ active, payload }: { active?: boolean; payload?: { payload: TrendRow }[] }) {
  const t = useTranslations("eval");
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const p = row.point;
  return (
    <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-strong)", borderRadius: 7, padding: 10, fontSize: 12 }}>
      <div className="mono">{formatRunTime(p.ran_at)}</div>
      <div>{t("agentDetail.tooltip.model", { model: p.model })}</div>
      <div>{t("agentDetail.tooltip.versions", { agent: p.agent_version, dataset: p.dataset_version })}</div>
      <div>{t("agentDetail.tooltip.skills", { skills: p.skills.map((s) => `${s.name} v${s.version}`).join(", ") || "—" })}</div>
      <div>{t("agentDetail.tooltip.costTrials", { cost: formatCost(p.cost_usd), trials: p.trials })}</div>
      <div>
        {formatPct(p.recall)} / {formatPct(p.precision)} / {formatPct(p.grounding_pass_rate)}
      </div>
    </div>
  );
}

export function TrendChart({ points }: { points: EvalTrendPoint[] }) {
  const t = useTranslations("eval");
  const rows = React.useMemo(() => trendRows(points), [points]);
  const changes = React.useMemo(() => datasetChangeIndexes(rows), [rows]);
  if (rows.length === 0) return <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("agentDetail.noTrend")}</div>;
  return (
    <div>
      {changes.length > 0 && (
        <div role="note" style={{ fontSize: 12.5, color: "var(--text-secondary)", marginBottom: 8 }}>
          {t("agentDetail.datasetChanged")}
        </div>
      )}
      <div style={{ width: "100%", height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 14, right: 14, bottom: 8, left: 0 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="i" hide />
            <YAxis domain={[0, 1]} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} axisLine={false} tickLine={false} width={44} />
            <Tooltip content={<PointTooltip />} />
            {changes.map((i) => (
              <ReferenceLine key={i} x={i} stroke="var(--text-muted)" strokeDasharray="4 3" />
            ))}
            <Line type="monotone" dataKey="recall" name={t("metrics.recall")} stroke="var(--accent)" strokeWidth={2} dot isAnimationActive={false} />
            <Line type="monotone" dataKey="precision" name={t("metrics.precision")} stroke="var(--ok)" strokeWidth={2} dot isAnimationActive={false} />
            <Line type="monotone" dataKey="grounding" name={t("metrics.grounding")} stroke="#d9a441" strokeWidth={2} dot isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
