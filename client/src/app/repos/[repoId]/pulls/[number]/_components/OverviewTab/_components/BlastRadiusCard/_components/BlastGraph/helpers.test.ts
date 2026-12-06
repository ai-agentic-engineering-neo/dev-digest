/* The pure rules of the blast graph: which nodes and edges the /blast answer makes, where they sit,
   and which of them a hovered or focused node lights up.
   Shapes assumed from plan C (steps 2 and 9):
   - `buildBlastGraph(blast) -> { columns: { changed, callers, endpoints, crons }: GraphNode[], edges: { from, to }[] }`,
     a node has `id`; ids are `sym:<symbol>`, `caller:<file>:<line>`, `ep:<endpoint>`, `cron:<cron>`;
   - `layoutGraph(graph) -> { nodes: { id, x, y }[], height }`, x = column index * COLUMN_GAP,
     y = index in the column * ROW_HEIGHT, height = longest column * ROW_HEIGHT;
   - `activePath(graph, id | null)` -> a collection of the active node ids (empty for null).
   The changed column holds the symbols of `downstream`, so an empty `downstream` gives empty columns. */
import { describe, it, expect } from "vitest";
import type { BlastRadius } from "@devdigest/shared";
import { COLUMN_GAP, ROW_HEIGHT } from "./constants";
import { activePath, buildBlastGraph, layoutGraph } from "./helpers";

const sym = (name: string) => ({ name, file: "src/helpers.ts", kind: "function" });

/** `runA` at src/a.ts:12 calls both symbols; GET /x is hit through both symbols. */
const BLAST: BlastRadius = {
  changed_symbols: [sym("helper"), sym("other"), sym("lonely")],
  downstream: [
    {
      symbol: "helper",
      callers: [
        { name: "runA", file: "src/a.ts", line: 12 },
        { name: "runB", file: "src/b.ts", line: 20 },
      ],
      endpoints_affected: ["GET /x"],
      crons_affected: ["nightly"],
    },
    {
      symbol: "other",
      callers: [
        { name: "runA", file: "src/a.ts", line: 12 },
        { name: "runC", file: "src/c.ts", line: 30 },
      ],
      endpoints_affected: ["GET /x", "POST /y"],
      crons_affected: [],
    },
  ],
  summary: "3 changed symbols · 3 callers · 2 endpoints · 1 cron",
};

const SYM_HELPER = "sym:helper";
const SYM_OTHER = "sym:other";
const A12 = "caller:src/a.ts:12";
const B20 = "caller:src/b.ts:20";
const C30 = "caller:src/c.ts:30";
const GET_X = "ep:GET /x";
const POST_Y = "ep:POST /y";
const NIGHTLY = "cron:nightly";

const ids = (nodes: Array<{ id: string }>) => nodes.map((n) => n.id);
const sorted = (set: Iterable<string>) => [...set].sort();

describe("buildBlastGraph", () => {
  it("makes the four columns from the answer, one node per distinct symbol, caller, endpoint and cron", () => {
    const { columns } = buildBlastGraph(BLAST);

    expect(Object.keys(columns).sort()).toEqual(["callers", "changed", "crons", "endpoints"]);
    // Symbols without downstream (lonely) are not drawn; the shared caller and endpoint are one node.
    expect(ids(columns.changed)).toEqual([SYM_HELPER, SYM_OTHER]);
    expect(ids(columns.callers)).toEqual([A12, B20, C30]);
    expect(ids(columns.endpoints)).toEqual([GET_X, POST_Y]);
    expect(ids(columns.crons)).toEqual([NIGHTLY]);
  });

  it("draws an edge from each symbol to its callers, endpoints and crons; a shared caller has two edges", () => {
    const { edges } = buildBlastGraph(BLAST);
    const keys = edges.map((e) => `${e.from}>${e.to}`).sort();

    expect(keys).toEqual(
      [
        `${SYM_HELPER}>${A12}`,
        `${SYM_HELPER}>${B20}`,
        `${SYM_HELPER}>${GET_X}`,
        `${SYM_HELPER}>${NIGHTLY}`,
        `${SYM_OTHER}>${A12}`,
        `${SYM_OTHER}>${C30}`,
        `${SYM_OTHER}>${GET_X}`,
        `${SYM_OTHER}>${POST_Y}`,
      ].sort(),
    );
    expect(edges.filter((e) => e.to === A12)).toHaveLength(2);
    expect(edges.filter((e) => e.to === GET_X)).toHaveLength(2);
  });

  it("gives empty columns and no edges for an empty downstream", () => {
    const graph = buildBlastGraph({ ...BLAST, downstream: [] });

    expect(graph.columns.changed).toEqual([]);
    expect(graph.columns.callers).toEqual([]);
    expect(graph.columns.endpoints).toEqual([]);
    expect(graph.columns.crons).toEqual([]);
    expect(graph.edges).toEqual([]);
  });

  it("keeps two callers of the same file on different lines apart", () => {
    const { columns } = buildBlastGraph({
      ...BLAST,
      downstream: [
        {
          symbol: "helper",
          callers: [
            { name: "one", file: "src/a.ts", line: 1 },
            { name: "two", file: "src/a.ts", line: 2 },
          ],
          endpoints_affected: [],
          crons_affected: [],
        },
      ],
    });
    expect(ids(columns.callers)).toEqual(["caller:src/a.ts:1", "caller:src/a.ts:2"]);
  });
});

describe("layoutGraph", () => {
  it("puts a node at x = column * COLUMN_GAP and y = index in its column * ROW_HEIGHT", () => {
    const layout = layoutGraph(buildBlastGraph(BLAST));
    const at = (id: string) => layout.nodes.find((n) => n.id === id);

    expect(at(SYM_HELPER)).toMatchObject({ x: 0 * COLUMN_GAP, y: 0 * ROW_HEIGHT });
    expect(at(SYM_OTHER)).toMatchObject({ x: 0 * COLUMN_GAP, y: 1 * ROW_HEIGHT });
    expect(at(A12)).toMatchObject({ x: 1 * COLUMN_GAP, y: 0 * ROW_HEIGHT });
    expect(at(B20)).toMatchObject({ x: 1 * COLUMN_GAP, y: 1 * ROW_HEIGHT });
    expect(at(C30)).toMatchObject({ x: 1 * COLUMN_GAP, y: 2 * ROW_HEIGHT });
    expect(at(GET_X)).toMatchObject({ x: 2 * COLUMN_GAP, y: 0 * ROW_HEIGHT });
    expect(at(POST_Y)).toMatchObject({ x: 2 * COLUMN_GAP, y: 1 * ROW_HEIGHT });
    expect(at(NIGHTLY)).toMatchObject({ x: 3 * COLUMN_GAP, y: 0 * ROW_HEIGHT });
    expect(layout.nodes).toHaveLength(8);
  });

  it("is deterministic and as high as the longest column", () => {
    const graph = buildBlastGraph(BLAST);
    expect(layoutGraph(graph)).toEqual(layoutGraph(graph));
    expect(layoutGraph(graph).height).toBe(3 * ROW_HEIGHT);
    expect(layoutGraph(buildBlastGraph({ ...BLAST, downstream: [] })).height).toBe(0);
  });
});

describe("activePath", () => {
  const graph = buildBlastGraph(BLAST);

  it("lights a symbol with its callers, endpoints and crons", () => {
    expect(sorted(activePath(graph, SYM_HELPER))).toEqual(
      [SYM_HELPER, A12, B20, GET_X, NIGHTLY].sort(),
    );
  });

  it("lights a caller with its symbols and the endpoints and crons of those symbols, not other callers", () => {
    expect(sorted(activePath(graph, A12))).toEqual(
      [A12, SYM_HELPER, SYM_OTHER, GET_X, POST_Y, NIGHTLY].sort(),
    );
    // A caller of one symbol only.
    expect(sorted(activePath(graph, C30))).toEqual([C30, SYM_OTHER, GET_X, POST_Y].sort());
  });

  it("lights an endpoint or a cron with the symbols that have it and the callers of those symbols", () => {
    expect(sorted(activePath(graph, POST_Y))).toEqual([POST_Y, SYM_OTHER, A12, C30].sort());
    expect(sorted(activePath(graph, GET_X))).toEqual(
      [GET_X, SYM_HELPER, SYM_OTHER, A12, B20, C30].sort(),
    );
    expect(sorted(activePath(graph, NIGHTLY))).toEqual([NIGHTLY, SYM_HELPER, A12, B20].sort());
  });

  it("lights nothing for null", () => {
    expect([...activePath(graph, null)]).toEqual([]);
  });
});
