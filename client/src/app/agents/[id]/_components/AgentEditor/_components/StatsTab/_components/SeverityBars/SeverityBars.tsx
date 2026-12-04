/* SeverityBars — weekly findings as stacked columns (critical at the bottom,
   then warning, then suggestion) with a legend. Plain divs, no chart lib. */
"use client";

import React from "react";
import { SEVERITY_COLOR, SEVERITY_ORDER } from "../../constants";
import { weekLabel } from "../../helpers";
import { s } from "./styles";

export interface SeverityWeek {
  week_start: string;
  CRITICAL: number;
  WARNING: number;
  SUGGESTION: number;
}

export function SeverityBars({
  weeks,
  legend,
}: {
  weeks: SeverityWeek[];
  /** Translated legend labels, keyed by severity. */
  legend: Record<(typeof SEVERITY_ORDER)[number], string>;
}) {
  const max = Math.max(1, ...weeks.map((w) => w.CRITICAL + w.WARNING + w.SUGGESTION));
  return (
    <div>
      <div style={s.chart}>
        {weeks.map((w) => {
          const total = w.CRITICAL + w.WARNING + w.SUGGESTION;
          return (
            <div key={w.week_start} style={s.col}>
              <div style={s.stack} title={`${weekLabel(w.week_start)}: ${total}`}>
                {/* column-reverse: first child sits at the bottom */}
                {SEVERITY_ORDER.map((sev) =>
                  w[sev] > 0 ? (
                    <div key={sev} style={s.segment(SEVERITY_COLOR[sev], (w[sev] / max) * 100)} />
                  ) : null,
                )}
              </div>
              <span style={s.xLabel}>{weekLabel(w.week_start)}</span>
            </div>
          );
        })}
      </div>
      <div style={s.legend}>
        {SEVERITY_ORDER.map((sev) => (
          <span key={sev} style={s.legendItem}>
            <span style={s.swatch(SEVERITY_COLOR[sev])} />
            {legend[sev]}
          </span>
        ))}
      </div>
    </div>
  );
}
