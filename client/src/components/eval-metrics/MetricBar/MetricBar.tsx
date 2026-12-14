/* MetricBar — small horizontal bar plus the percent; "—" and an empty bar when there is no data. */
import React from "react";
import { MetricValue } from "../MetricValue";

export function MetricBar({ value, color = "var(--accent)" }: { value: number | null | undefined; color?: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span style={{ width: 56, height: 6, background: "var(--bg-hover)", borderRadius: 3, overflow: "hidden" }}>
        <span style={{ display: "block", width: `${Math.round((value ?? 0) * 100)}%`, height: "100%", background: color }} />
      </span>
      <span className="tnum" style={{ fontSize: 12.5, minWidth: 34 }}>
        <MetricValue value={value} />
      </span>
    </span>
  );
}
