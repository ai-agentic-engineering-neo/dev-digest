/* StackedBars — vertical stacked columns with a legend (plain divs, no Recharts).
   Each column stacks its segments bottom-up in the given order; heights are
   relative to the tallest column. */
import React from "react";

export interface StackedSegment {
  /** Series name (used in the segment's tooltip). */
  label: string;
  value: number;
  color: string;
}

export interface StackedColumn {
  /** Axis label under the column. */
  label: string;
  /** Tooltip / accessible name for the whole column (defaults to `label`). */
  title?: string;
  segments: StackedSegment[];
}

export interface StackedLegendItem {
  label: string;
  color: string;
}

export function StackedBars({
  columns,
  legend,
  height = 140,
  barWidth = 28,
}: {
  columns: StackedColumn[];
  legend?: StackedLegendItem[];
  /** Plot height in px (labels and legend excluded). */
  height?: number;
  barWidth?: number;
}) {
  const totals = columns.map((c) => c.segments.reduce((sum, sg) => sum + Math.max(0, sg.value), 0));
  const max = Math.max(0, ...totals);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height, borderBottom: "1px solid var(--border)" }}>
        {columns.map((col, i) => {
          const total = totals[i] ?? 0;
          const colHeight = max > 0 ? (total / max) * height : 0;
          return (
            <div
              key={i}
              role="group"
              aria-label={col.title ?? col.label}
              title={col.title ?? col.label}
              data-total={total}
              style={{ flex: 1, display: "flex", justifyContent: "center", alignItems: "flex-end", height: "100%" }}
            >
              <div
                style={{
                  width: barWidth,
                  height: colHeight,
                  display: "flex",
                  flexDirection: "column-reverse",
                  borderRadius: "3px 3px 0 0",
                  overflow: "hidden",
                }}
              >
                {col.segments.map((sg, j) =>
                  sg.value > 0 ? (
                    <div
                      key={j}
                      title={`${sg.label}: ${sg.value}`}
                      data-segment={sg.label}
                      data-value={sg.value}
                      style={{ height: `${(sg.value / total) * 100}%`, background: sg.color }}
                    />
                  ) : null,
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        {columns.map((col, i) => (
          <span
            key={i}
            className="mono"
            style={{ flex: 1, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}
          >
            {col.label}
          </span>
        ))}
      </div>
      {legend && legend.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
          {legend.map((l) => (
            <span
              key={l.label}
              style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-secondary)" }}
            >
              <span style={{ width: 9, height: 9, borderRadius: 2, background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
