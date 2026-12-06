/* BlastGraph — the blast map as three columns: changed symbols, their callers,
   and the endpoints and crons those callers reach. Plain SVG, no library. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { DownstreamImpact } from "@devdigest/shared";
import { LABEL_OFFSET, LEGEND_KINDS, NODE_RADIUS } from "./constants";
import { graphLayout, shortLabel } from "./helpers";
import { s } from "./styles";

interface BlastGraphProps {
  downstream: DownstreamImpact[];
}

export function BlastGraph({ downstream }: BlastGraphProps) {
  const t = useTranslations("blast");
  if (downstream.length === 0) return <div style={s.empty}>{t("graph.empty")}</div>;
  const { width, height, nodes, edges } = graphLayout(downstream);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return (
    <div style={s.wrap}>
      <svg role="img" aria-label={t("graph.ariaLabel")} viewBox={`0 0 ${width} ${height}`} style={s.svg}>
        {edges.map((e) => {
          const a = byId.get(e.from);
          const b = byId.get(e.to);
          if (!a || !b) return null;
          return <line key={`${e.from}->${e.to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={s.edge} />;
        })}
        {nodes.map((n) => (
          <g key={n.id}>
            <circle cx={n.x} cy={n.y} r={NODE_RADIUS} style={s.dot(n.kind)} />
            <text x={n.x + LABEL_OFFSET} y={n.y + 4} style={s.label}>
              {shortLabel(n.label)}
            </text>
          </g>
        ))}
      </svg>
      <div style={s.legend}>
        {LEGEND_KINDS.map((k) => (
          <span key={k} style={s.legendItem}>
            <span style={s.swatch(k)} />
            {t(`legend.${k}`)}
          </span>
        ))}
      </div>
    </div>
  );
}
