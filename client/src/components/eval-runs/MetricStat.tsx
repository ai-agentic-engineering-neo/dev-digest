/* MetricStat — a metric card with its change against the previous run, as
   `↑ 4pt` in words and colour; a sparkline when there are at least two points. */
"use client";

import React from "react";
import { MetricCard } from "@devdigest/ui";
import type { CardDelta } from "@/lib/eval-metrics";
import { s } from "./styles";

export function MetricStat({
  label,
  value,
  delta,
  trend,
}: {
  label: string;
  value: string;
  delta: CardDelta | null;
  trend?: number[];
}) {
  return (
    <div style={s.stat}>
      <MetricCard label={label} value={value} trend={trend && trend.length >= 2 ? trend : undefined} />
      {delta && <span style={s.statDelta(delta.tone)}>{delta.text}</span>}
    </div>
  );
}
