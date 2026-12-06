/* BlastGraph — the four-column SVG graph (Changed -> Callers -> Endpoints -> Crons) built from the
   already loaded /blast answer. Hovering or focusing a node lights its path and mutes the rest.
   Every text from the index is rendered as text. */
"use client";

import React, { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { BlastRadius } from "@devdigest/shared";
import { callerHref } from "../../helpers";
import {
  COLUMNS,
  COLUMN_GAP,
  HEADER_HEIGHT,
  MAX_LABEL_CHARS,
  NODE_HEIGHT,
  NODE_WIDTH,
  PADDING,
} from "./constants";
import { activePath, buildBlastGraph, layoutGraph, type GraphColumn, type GraphNode } from "./helpers";
import { COLUMN_STROKE, litEdgeStyle, mutedStyle, s } from "./styles";

interface BlastGraphProps {
  blast: BlastRadius;
  repoFullName: string | null;
  /** The sha the caller links point at. */
  sha: string;
}

const cut = (text: string) => (text.length > MAX_LABEL_CHARS ? `${text.slice(0, MAX_LABEL_CHARS - 1)}…` : text);

export function BlastGraph({ blast, repoFullName, sha }: BlastGraphProps) {
  const t = useTranslations("blast");
  const graph = useMemo(() => buildBlastGraph(blast), [blast]);
  const layout = useMemo(() => layoutGraph(graph), [graph]);
  const [active, setActive] = useState<string | null>(null);

  if (blast.downstream.length === 0) return <span style={s.empty}>{t("graph.empty")}</span>;

  const lit = activePath(graph, active);
  const hasActive = active !== null;
  const pos = new Map(layout.nodes.map((n) => [n.id, n]));
  const columnOf = new Map<string, GraphColumn>();
  for (const column of COLUMNS) for (const n of graph.columns[column]) columnOf.set(n.id, column);

  const width = (COLUMNS.length - 1) * COLUMN_GAP + NODE_WIDTH + PADDING * 2;
  const height = HEADER_HEIGHT + layout.height + PADDING * 2;
  const originX = PADDING;
  const originY = PADDING + HEADER_HEIGHT;

  return (
    <div style={s.wrap}>
      <svg role="img" aria-label={t("graph.ariaLabel")} width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={s.svg}>
        {COLUMNS.map((column, i) => (
          <text key={column} x={originX + i * COLUMN_GAP} y={PADDING + 14} style={s.heading}>
            {t(`graph.column.${column}`)}
          </text>
        ))}

        {graph.edges.map((edge) => {
          const a = pos.get(edge.from);
          const b = pos.get(edge.to);
          if (!a || !b) return null;
          const x1 = originX + a.x + NODE_WIDTH;
          const y1 = originY + a.y + NODE_HEIGHT / 2;
          const x2 = originX + b.x;
          const y2 = originY + b.y + NODE_HEIGHT / 2;
          const mid = (x1 + x2) / 2;
          const isLit = lit.has(edge.from) && lit.has(edge.to);
          return (
            <path
              key={`${edge.from}>${edge.to}`}
              d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
              data-active={isLit}
              style={{ ...s.edge, ...mutedStyle(hasActive && !isLit), ...litEdgeStyle(isLit) }}
            />
          );
        })}

        {COLUMNS.flatMap((column) =>
          graph.columns[column].map((node) => {
            const at = pos.get(node.id);
            if (!at) return null;
            const isLit = lit.has(node.id);
            return (
              <g
                key={node.id}
                transform={`translate(${originX + at.x} ${originY + at.y})`}
                tabIndex={0}
                data-active={isLit}
                style={{ ...s.node, ...mutedStyle(hasActive && !isLit) }}
                onMouseEnter={() => setActive(node.id)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(node.id)}
                onBlur={() => setActive(null)}
              >
                <NodeBody node={node} stroke={COLUMN_STROKE[column]} repoFullName={repoFullName} sha={sha} />
              </g>
            );
          }),
        )}
      </svg>
    </div>
  );
}

function NodeBody({
  node,
  stroke,
  repoFullName,
  sha,
}: {
  node: GraphNode;
  stroke: string;
  repoFullName: string | null;
  sha: string;
}) {
  const t = useTranslations("blast");
  const isCaller = node.file !== undefined && node.line !== undefined;
  const where = isCaller ? t("callerLink", { file: node.file as string, line: node.line as number }) : null;
  const href = isCaller ? callerHref(repoFullName, sha, { file: node.file as string, line: node.line as number }) : null;

  const body = (
    <>
      <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx={6} style={{ ...s.rect, stroke }} />
      <text x={10} y={isCaller ? 18 : NODE_HEIGHT / 2 + 4} style={s.label}>
        {cut(node.label)}
      </text>
      {where && (
        <text x={10} y={34} style={s.sub}>
          {cut(where)}
        </text>
      )}
    </>
  );

  return (
    <>
      <title>{where ? `${node.label} ${where}` : node.label}</title>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" style={s.link}>
          {body}
        </a>
      ) : (
        body
      )}
    </>
  );
}
