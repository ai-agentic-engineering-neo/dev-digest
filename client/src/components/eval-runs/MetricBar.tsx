/* MetricBar — a thin coloured bar for a 0–1 rate with its percent in mono; "—" and an empty bar when unknown. */
import React from "react";
import { formatRate } from "@/lib/eval-metrics";
import { s } from "./styles";

export function MetricBar({ value, color, label }: { value: number | null | undefined; color: string; label?: string }) {
  return (
    <span style={s.bar} aria-label={label}>
      <span style={s.barTrack}>
        <span style={s.barFill(color, value ?? 0)} />
      </span>
      <span className="mono" style={s.barValue}>
        {formatRate(value)}
      </span>
    </span>
  );
}
