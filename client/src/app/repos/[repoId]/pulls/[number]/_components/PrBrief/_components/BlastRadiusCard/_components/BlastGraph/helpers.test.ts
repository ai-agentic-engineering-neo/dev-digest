import { describe, it, expect } from "vitest";
import type { BlastDownstream } from "@devdigest/shared";
import { COLUMN_X, GRAPH_MAX_CALLER_NODES, LABEL_MAX } from "./constants";
import { edgePath, layoutBlastGraph, truncateLabel } from "./helpers";

const hop = (name: string, file: string, depth: number, via: string) => ({ name, file, line: 3, depth, via });
const group = (symbol: string, callers: ReturnType<typeof hop>[]): BlastDownstream => ({
  symbol,
  callers,
  endpoints_affected: [],
  crons_affected: [],
  rank: 1,
});
const noLink = () => null;

describe("layoutBlastGraph", () => {
  it("puts symbols, direct and indirect callers, endpoints and crons in their own columns with the right edges", () => {
    const layout = layoutBlastGraph(
      [group("charge", [hop("checkout", "src/checkout.ts", 1, "charge"), hop("route", "src/routes.ts", 2, "checkout")])],
      { "src/routes.ts": { endpoints: ["POST /pay"], crons: ["0 3 * * *"] } },
      (f, l) => `https://gh/${f}#${l}`,
    );
    const by = (kind: string) => layout.nodes.filter((n) => n.kind === kind);
    expect(by("symbol").map((n) => n.x)).toEqual([COLUMN_X[0]]);
    expect(by("caller").map((n) => n.x)).toEqual([COLUMN_X[1]]);
    expect(by("indirect").map((n) => n.x)).toEqual([COLUMN_X[2]]);
    expect(by("indirect")[0]!.title).toContain("(via checkout)");
    expect(by("caller")[0]!.href).toBe("https://gh/src/checkout.ts#3");
    expect(by("endpoint")).toHaveLength(1);
    expect(by("cron")).toHaveLength(1);
    const pairs = layout.edges.map((e) => `${e.from}>${e.to}:${e.weak}`);
    expect(pairs).toContain("s:charge>c:src/checkout.ts|checkout:false");
    expect(pairs).toContain("c:src/checkout.ts|checkout>c:src/routes.ts|route:false");
    expect(pairs).toContain("c:src/routes.ts|route>e:POST /pay:true");
    expect(pairs).toContain("c:src/routes.ts|route>k:0 3 * * *:true");
  });

  it("draws a caller shared by two symbols once, at its smallest depth", () => {
    const layout = layoutBlastGraph(
      [group("a", [hop("shared", "s.ts", 2, "x")]), group("b", [hop("shared", "s.ts", 1, "b")])],
      {},
      noLink,
    );
    const shared = layout.nodes.filter((n) => n.id === "c:s.ts|shared");
    expect(shared).toHaveLength(1);
    expect(shared[0]!.kind).toBe("caller");
  });

  it("caps caller nodes, filling depth 1 first, and counts the hidden rest", () => {
    const direct = Array.from({ length: GRAPH_MAX_CALLER_NODES }, (_, i) => hop(`d${i}`, `d${i}.ts`, 1, "s"));
    const deep = [hop("deep", "deep.ts", 2, "d0")];
    const layout = layoutBlastGraph([group("s", [...deep, ...direct])], {}, noLink);
    expect(layout.hiddenCallers).toBe(1);
    expect(layout.nodes.some((n) => n.id === "c:deep.ts|deep")).toBe(false);
  });

  it("clamps a depth beyond the available columns into the last caller column", () => {
    const layout = layoutBlastGraph([group("s", [hop("far", "f.ts", 7, "x")])], {}, noLink);
    const far = layout.nodes.find((n) => n.id === "c:f.ts|far")!;
    expect(far.x).toBe(COLUMN_X[COLUMN_X.length - 2]);
  });
});

describe("truncateLabel / edgePath", () => {
  it("truncates with an ellipsis only past the max", () => {
    expect(truncateLabel("short")).toBe("short");
    const cut = truncateLabel("x".repeat(40));
    expect(cut).toHaveLength(LABEL_MAX);
    expect(cut.endsWith("…")).toBe(true);
  });
  it("builds a cubic path from the right edge of a to the left edge of b", () => {
    const a = { id: "a", kind: "symbol", label: "", title: "", x: 100, y: 10, width: 20 } as const;
    const b = { id: "b", kind: "caller", label: "", title: "", x: 300, y: 50, width: 40 } as const;
    expect(edgePath(a, b)).toBe("M110,10 C195,10 195,50 280,50");
  });
});
