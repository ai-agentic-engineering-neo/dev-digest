/* The pure rules of the blast graph: which nodes and edges the /blast answer makes, where they sit,
   and which of them a hovered or focused node lights up. */
import type { BlastRadius } from "@devdigest/shared";
import { COLUMNS, COLUMN_GAP, ROW_HEIGHT } from "./constants";

export type GraphColumn = (typeof COLUMNS)[number];

export interface GraphNode {
  id: string;
  /** The main text: a symbol, caller function, endpoint or cron name. */
  label: string;
  /** Callers only: where the call is. */
  file?: string;
  line?: number;
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface BlastGraphData {
  columns: Record<GraphColumn, GraphNode[]>;
  edges: GraphEdge[];
}

export interface GraphLayout {
  nodes: { id: string; x: number; y: number }[];
  height: number;
}

/**
 * Nodes come from `downstream` only (symbols without callers, endpoints or crons are not drawn).
 * Edges start at the symbol: the answer lists endpoints and crons per symbol, not per caller.
 * Order is the order of first appearance.
 */
export function buildBlastGraph(blast: BlastRadius): BlastGraphData {
  const columns: Record<GraphColumn, Map<string, GraphNode>> = {
    changed: new Map(),
    callers: new Map(),
    endpoints: new Map(),
    crons: new Map(),
  };
  const edges = new Map<string, GraphEdge>();
  const link = (from: string, to: string) => edges.set(`${from}>${to}`, { from, to });

  for (const group of blast.downstream) {
    const symId = `sym:${group.symbol}`;
    columns.changed.set(symId, { id: symId, label: group.symbol });
    for (const c of group.callers) {
      const id = `caller:${c.file}:${c.line}`;
      if (!columns.callers.has(id)) columns.callers.set(id, { id, label: c.name, file: c.file, line: c.line });
      link(symId, id);
    }
    for (const e of group.endpoints_affected) {
      const id = `ep:${e}`;
      columns.endpoints.set(id, { id, label: e });
      link(symId, id);
    }
    for (const c of group.crons_affected) {
      const id = `cron:${c}`;
      columns.crons.set(id, { id, label: c });
      link(symId, id);
    }
  }
  return {
    columns: {
      changed: [...columns.changed.values()],
      callers: [...columns.callers.values()],
      endpoints: [...columns.endpoints.values()],
      crons: [...columns.crons.values()],
    },
    edges: [...edges.values()],
  };
}

/** x = column index * COLUMN_GAP, y = index in the column * ROW_HEIGHT; as high as the longest column. */
export function layoutGraph(graph: BlastGraphData): GraphLayout {
  const nodes: GraphLayout["nodes"] = [];
  let rows = 0;
  COLUMNS.forEach((column, col) => {
    graph.columns[column].forEach((node, row) => nodes.push({ id: node.id, x: col * COLUMN_GAP, y: row * ROW_HEIGHT }));
    rows = Math.max(rows, graph.columns[column].length);
  });
  return { nodes, height: rows * ROW_HEIGHT };
}

/**
 * The nodes lit by a hovered or focused node `id`:
 * - a symbol: itself, its callers, endpoints and crons;
 * - a caller: itself, its symbols, and the endpoints and crons of those symbols;
 * - an endpoint or cron: itself, the symbols that have it, and the callers of those symbols.
 * An edge is lit when both of its ends are.
 */
export function activePath(graph: BlastGraphData, id: string | null): Set<string> {
  const lit = new Set<string>();
  if (id === null) return lit;
  lit.add(id);
  const neighbours = (of: string[]) =>
    graph.edges.flatMap((e) => (of.includes(e.from) ? [e.to] : of.includes(e.to) ? [e.from] : []));

  if (id.startsWith("sym:")) {
    for (const n of neighbours([id])) lit.add(n);
    return lit;
  }
  const symbols = neighbours([id]);
  for (const s of symbols) lit.add(s);
  const keep = id.startsWith("caller:") ? (n: string) => !n.startsWith("caller:") : (n: string) => n.startsWith("caller:");
  for (const n of neighbours(symbols)) if (keep(n)) lit.add(n);
  return lit;
}
