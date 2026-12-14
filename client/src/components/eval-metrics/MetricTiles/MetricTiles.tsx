/* MetricTiles — Recall / Precision / Grounding pass rate / cases-passed tiles for one run,
   each optionally with a delta in points against `previous` and a sparkline. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Sparkline } from "@devdigest/ui";
import type { EvalMetrics } from "@devdigest/shared";
import { deltaPoints, type MetricKey } from "@/lib/eval-metrics";
import { MetricValue } from "../MetricValue";
import { s } from "./styles";

export type MetricTrends = Partial<Record<MetricKey, number[]>>;

const TILES: { key: MetricKey; labelKey: string; tipKey?: string }[] = [
  { key: "recall", labelKey: "metrics.recall" },
  { key: "precision", labelKey: "metrics.precision" },
  { key: "grounding_pass_rate", labelKey: "metrics.grounding", tipKey: "metrics.groundingTip" },
];

export function MetricTiles({
  metrics,
  previous,
  trends,
}: {
  metrics: EvalMetrics | null;
  previous?: EvalMetrics | null;
  trends?: MetricTrends;
}) {
  const t = useTranslations("eval");
  return (
    <div style={s.row}>
      {TILES.map(({ key, labelKey, tipKey }) => {
        const delta = deltaPoints(previous?.[key], metrics?.[key]);
        const trend = trends?.[key];
        return (
          <div key={key} style={s.tile} data-testid={`tile-${key}`}>
            <div style={s.head}>
              <span style={s.label} title={tipKey ? t(tipKey) : undefined}>
                {t(labelKey)}
              </span>
              {trend && trend.length > 1 && <Sparkline data={trend} w={56} h={20} />}
            </div>
            <div style={s.valueRow}>
              <span className="tnum" style={s.value}>
                <MetricValue value={metrics?.[key]} />
              </span>
              {delta != null && delta !== 0 && (
                <span style={s.delta(delta > 0)}>
                  {delta > 0 ? "▲" : "▼"} {t("metrics.deltaPoints", { points: Math.abs(delta) })}
                </span>
              )}
            </div>
          </div>
        );
      })}
      <div style={s.tile} data-testid="tile-cases">
        <div style={s.head}>
          <span style={s.label}>{t("metrics.casesPassed")}</span>
        </div>
        <div style={s.valueRow}>
          <span className="tnum" style={s.value}>
            {metrics ? t("metrics.casesOf", { passed: metrics.cases_passed, total: metrics.cases_scored }) : "—"}
          </span>
        </div>
      </div>
    </div>
  );
}
