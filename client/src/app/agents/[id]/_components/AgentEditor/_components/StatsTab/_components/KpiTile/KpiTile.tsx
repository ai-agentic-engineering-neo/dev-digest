/* KpiTile — one headline number on the Stats tab: uppercase label, big value
   with an optional unit, plus optional accessories (delta beside the value,
   a score ring in the corner, a sparkline underneath). */
"use client";

import React from "react";
import { s } from "./styles";

export function KpiTile({
  label,
  value,
  unit,
  aside,
  corner,
  below,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  /** Rendered right of the value (e.g. a cost delta). */
  aside?: React.ReactNode;
  /** Rendered in the top-right corner (e.g. a score ring). */
  corner?: React.ReactNode;
  /** Rendered under the value (e.g. a sparkline). */
  below?: React.ReactNode;
}) {
  return (
    <div style={s.tile}>
      <div style={s.head}>
        <span style={s.label}>{label}</span>
        {corner}
      </div>
      <div style={s.valueRow}>
        <span className="tnum" style={s.value}>
          {value}
          {unit && <span style={s.unit}>{unit}</span>}
        </span>
        {aside}
      </div>
      {below && <div style={s.below}>{below}</div>}
    </div>
  );
}
