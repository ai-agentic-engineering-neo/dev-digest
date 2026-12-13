import type { DownstreamImpact } from "@devdigest/shared";
import { GRAPH_DIMS, GRAPH_LABEL_MAX, type GraphDims, type GraphNodeKind } from "./constants";

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  x: number;
  y: number;
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface GraphLayout {
  width: number;
  height: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/**
 * Three columns: changed symbols, unique callers (by `file:line`), then unique
 * endpoints followed by crons. A symbol links to each of its callers, and each
 * caller links to the endpoints and crons of its symbol's group.
 */
export function graphLayout(downstream: DownstreamImpact[], dims: GraphDims = GRAPH_DIMS): GraphLayout {
  const symbols: GraphNode[] = [];
  const callers: GraphNode[] = [];
  const targets: GraphNode[] = [];
  const columns = [symbols, callers, targets];
  const seen = new Set<string>();
  const edgeKeys = new Set<string>();
  const edges: GraphEdge[] = [];

  const addNode = (col: number, id: string, kind: GraphNodeKind, label: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    columns[col]?.push({ id, kind, label, x: dims.columnX[col] ?? 0, y: 0 });
  };
  const addEdge = (from: string, to: string) => {
    const key = `${from}->${to}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ from, to });
  };

  for (const d of downstream) addNode(0, `s:${d.symbol}`, "symbol", d.symbol);
  for (const d of downstream) {
    for (const c of d.callers) addNode(1, `c:${c.file}:${c.line}`, "caller", c.name);
  }
  for (const d of downstream) {
    for (const e of d.endpoints_affected) addNode(2, `e:${e}`, "endpoint", e);
  }
  for (const d of downstream) {
    for (const k of d.crons_affected) addNode(2, `k:${k}`, "cron", k);
  }
  for (const d of downstream) {
    for (const c of d.callers) {
      const callerId = `c:${c.file}:${c.line}`;
      addEdge(`s:${d.symbol}`, callerId);
      for (const e of d.endpoints_affected) addEdge(callerId, `e:${e}`);
      for (const k of d.crons_affected) addEdge(callerId, `k:${k}`);
    }
  }

  // The endpoint column lists endpoints before crons whatever the order they were met in.
  targets.sort((a, b) => Number(a.kind === "cron") - Number(b.kind === "cron"));
  const rows = Math.max(1, ...columns.map((c) => c.length));
  for (const col of columns) col.forEach((n, i) => (n.y = dims.padY + i * dims.rowHeight));

  return {
    width: dims.width,
    height: dims.padY * 2 + (rows - 1) * dims.rowHeight,
    nodes: columns.flat(),
    edges,
  };
}

/** A label cut to `max` characters with an ellipsis. */
export function shortLabel(label: string, max: number = GRAPH_LABEL_MAX): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}
