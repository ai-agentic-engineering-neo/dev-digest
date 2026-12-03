/* Pure layout of the blast-radius graph (no React). */
import type { BlastCallerHop, BlastDownstream, BlastFileFacts } from "@devdigest/shared";
import {
  COLUMN_X,
  GRAPH_MAX_CALLER_NODES,
  GRAPH_PAD_Y,
  LABEL_MAX,
  NODE_HEIGHT,
  NODE_WIDTH,
  ROW_GAP,
} from "./constants";
import type { GraphEdge, GraphLayout, GraphNode } from "./types";

/** Cut a label to `max` characters, ending with an ellipsis. */
export function truncateLabel(s: string, max: number = LABEL_MAX): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Cubic path from the right edge of `a` to the left edge of `b`. */
export function edgePath(a: GraphNode, b: GraphNode): string {
  const x1 = a.x + a.width / 2;
  const x2 = b.x - b.width / 2;
  const mx = (x1 + x2) / 2;
  return `M${x1},${a.y} C${mx},${a.y} ${mx},${b.y} ${x2},${b.y}`;
}

const callerKey = (c: BlastCallerHop) => `${c.file}|${c.name}`;
/** Caller columns are 1..(COLUMN_X.length - 2); deeper hops share the last one. */
const callerColumn = (depth: number) => Math.min(depth, COLUMN_X.length - 2);

export function layoutBlastGraph(
  downstream: BlastDownstream[],
  factsByFile: Record<string, BlastFileFacts>,
  linkFor: (file: string, line: number) => string | null,
): GraphLayout {
  const symbols = downstream.map((d) => d.symbol);
  // Unique callers at their smallest depth; depth 1 fills the node budget first.
  const unique = new Map<string, BlastCallerHop>();
  for (const d of downstream)
    for (const c of d.callers) {
      const prev = unique.get(callerKey(c));
      if (!prev || c.depth < prev.depth) unique.set(callerKey(c), c);
    }
  const ordered = [...unique.values()].sort((a, b) => a.depth - b.depth);
  const visible = ordered.slice(0, GRAPH_MAX_CALLER_NODES);
  const hiddenCallers = ordered.length - visible.length;
  const visibleKeys = new Set(visible.map(callerKey));

  const endpoints: string[] = [];
  const crons: string[] = [];
  for (const c of visible) {
    const f = factsByFile[c.file];
    if (!f) continue;
    for (const e of f.endpoints) if (!endpoints.includes(e)) endpoints.push(e);
    for (const cr of f.crons) if (!crons.includes(cr)) crons.push(cr);
  }

  const columns: GraphNode[][] = COLUMN_X.map(() => []);
  const push = (col: number, n: Omit<GraphNode, "x" | "y" | "width">) => {
    columns[col]?.push({ ...n, x: COLUMN_X[col] ?? 0, y: 0, width: NODE_WIDTH[col] ?? 0 });
  };
  for (const s of symbols)
    push(0, { id: `s:${s}`, kind: "symbol", label: truncateLabel(`${s}()`), title: `${s}()` });
  for (const c of visible) {
    const col = callerColumn(c.depth);
    const indirect = c.depth > 1;
    push(col, {
      id: `c:${callerKey(c)}`,
      kind: indirect ? "indirect" : "caller",
      label: truncateLabel(c.name),
      title: `${c.name} — ${c.file}:${c.line}${indirect ? ` (via ${c.via})` : ""}`,
      href: linkFor(c.file, c.line),
    });
  }
  const last = COLUMN_X.length - 1;
  for (const e of endpoints) push(last, { id: `e:${e}`, kind: "endpoint", label: truncateLabel(e), title: e });
  for (const cr of crons) push(last, { id: `k:${cr}`, kind: "cron", label: truncateLabel(cr), title: cr });

  const maxRows = Math.max(1, ...columns.map((c) => c.length));
  const colHeight = (n: number) => (n - 1) * ROW_GAP;
  const maxHeight = colHeight(maxRows);
  for (const col of columns) {
    const offset = (maxHeight - colHeight(col.length)) / 2;
    col.forEach((n, i) => {
      n.y = GRAPH_PAD_Y + offset + i * ROW_GAP;
    });
  }
  const nodes = columns.flat();
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const addEdge = (from: string, to: string, weak: boolean) => {
    const id = `${from}>${to}`;
    if (seen.has(id) || !byId.has(from) || !byId.has(to)) return;
    seen.add(id);
    edges.push({ id, from, to, weak });
  };
  for (const d of downstream)
    for (const c of d.callers) {
      if (!visibleKeys.has(callerKey(c))) continue;
      const me = `c:${callerKey(c)}`;
      if (c.depth <= 1) addEdge(`s:${d.symbol}`, me, false);
      else {
        const parent = d.callers.find((p) => p.depth === c.depth - 1 && p.name === c.via);
        if (parent) addEdge(`c:${callerKey(parent)}`, me, false);
      }
      const f = factsByFile[c.file];
      if (f) {
        for (const e of f.endpoints) addEdge(me, `e:${e}`, true);
        for (const cr of f.crons) addEdge(me, `k:${cr}`, true);
      }
    }

  return { nodes, edges, height: 2 * GRAPH_PAD_Y + maxHeight + NODE_HEIGHT, hiddenCallers };
}
