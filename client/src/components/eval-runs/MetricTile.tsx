/* MetricTile — a small uppercase label, a big coloured value, an optional change chip, sparkline and sub-line. */
import React from "react";
import { Sparkline } from "@devdigest/ui";
import type { CardDelta } from "@/lib/eval-metrics";
import { s } from "./styles";

export interface MetricTileProps {
  label: string;
  value: string;
  color: string;
  delta?: CardDelta | null;
  sparkline?: number[];
  sub?: string;
}

export function MetricTile({ label, value, color, delta, sparkline, sub }: MetricTileProps) {
  return (
    <div style={s.tile}>
      <span style={s.tileLabel}>{label}</span>
      <div style={s.tileRow}>
        <span style={s.tileValue(color)}>{value}</span>
        {delta && <span style={s.deltaChip(delta.tone)}>{delta.text}</span>}
        {sparkline && (
          <span style={s.tileSpark}>
            <Sparkline data={sparkline} color={color} />
          </span>
        )}
      </div>
      {sub && <span style={s.tileSub}>{sub}</span>}
    </div>
  );
}
