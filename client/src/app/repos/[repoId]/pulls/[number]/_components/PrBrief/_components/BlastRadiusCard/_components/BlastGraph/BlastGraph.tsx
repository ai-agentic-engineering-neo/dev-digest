"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BlastDownstream, BlastFileFacts } from "@devdigest/shared";
import { GRAPH_WIDTH, NODE_HEIGHT } from "./constants";
import { edgePath, layoutBlastGraph } from "./helpers";
import type { GraphNode } from "./types";

interface BlastGraphProps {
  downstream: BlastDownstream[];
  factsByFile: Record<string, BlastFileFacts>;
  linkFor: (file: string, line: number) => string | null;
}

const NODE_STROKE: Record<GraphNode["kind"], string> = {
  symbol: "stroke-accent",
  caller: "stroke-border-strong",
  indirect: "stroke-border",
  endpoint: "stroke-accent",
  cron: "stroke-warn",
};

const LEGEND = [
  { key: "symbol", dot: "bg-accent" },
  { key: "callers", dot: "bg-border-strong" },
  { key: "indirect", dot: "bg-border" },
  { key: "endpoints", dot: "bg-accent" },
  { key: "crons", dot: "bg-warn" },
] as const;

/** Dependency-free SVG: changed symbols → callers → indirect callers → endpoints / crons. */
export function BlastGraph({ downstream, factsByFile, linkFor }: BlastGraphProps) {
  const t = useTranslations("blast.graph");
  const { nodes, edges, height, hiddenCallers } = layoutBlastGraph(downstream, factsByFile, linkFor);
  if (!nodes.some((n) => n.kind === "caller" || n.kind === "indirect")) {
    return <span className="text-sm text-text-muted">{t("empty")}</span>;
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));

  return (
    <div>
      <div className="overflow-x-auto">
        <svg role="img" aria-label={t("ariaLabel")} viewBox={`0 0 ${GRAPH_WIDTH} ${height}`} width="100%" className="block">
          {edges.map((e) => {
            const a = byId.get(e.from);
            const b = byId.get(e.to);
            if (!a || !b) return null;
            return (
              <path
                key={e.id}
                d={edgePath(a, b)}
                fill="none"
                strokeWidth={1.5}
                className={e.weak ? "stroke-border" : "stroke-border-strong"}
              />
            );
          })}
          {nodes.map((n) => {
            const g = (
              <g key={n.id} transform={`translate(${n.x - n.width / 2},${n.y - NODE_HEIGHT / 2})`}>
                <rect
                  rx={6}
                  width={n.width}
                  height={NODE_HEIGHT}
                  strokeWidth={1.25}
                  strokeDasharray={n.kind === "indirect" ? "4 3" : undefined}
                  className={`fill-bg-elevated ${NODE_STROKE[n.kind]}`}
                />
                <text
                  x={n.width / 2}
                  y={NODE_HEIGHT / 2 + 4}
                  textAnchor="middle"
                  className="fill-text-primary font-mono text-[11px]"
                >
                  {n.label}
                </text>
                <title>{n.title}</title>
              </g>
            );
            return n.href ? (
              <a key={n.id} href={n.href} target="_blank" rel="noreferrer">
                {g}
              </a>
            ) : (
              g
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-3.5 text-[11px] text-text-muted mt-2">
        {LEGEND.map((l) => (
          <span key={l.key} className="inline-flex items-center gap-1.5">
            <span className={`inline-block size-2 rounded-full ${l.dot}`} />
            {t(`legend.${l.key}`)}
          </span>
        ))}
      </div>
      {hiddenCallers > 0 && <div className="text-[11px] text-text-muted mt-1">{t("more", { count: hiddenCallers })}</div>}
    </div>
  );
}
