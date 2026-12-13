import { describe, it, expect } from "vitest";
import type { DownstreamImpact } from "@devdigest/shared";
import { graphLayout, shortLabel } from "./helpers";

const shared = { name: "start", file: "src/server.ts", line: 9 };
const DOWN: DownstreamImpact[] = [
  { symbol: "a", callers: [shared, { name: "x", file: "src/x.ts", line: 1 }], endpoints_affected: ["GET /a"], crons_affected: ["nightly"] },
  { symbol: "b", callers: [shared], endpoints_affected: ["GET /a"], crons_affected: [] },
];

describe("graphLayout", () => {
  it("builds one column per kind, deduplicating shared callers and endpoints", () => {
    const { nodes } = graphLayout(DOWN);
    const count = (k: string) => nodes.filter((n) => n.kind === k).length;
    expect([count("symbol"), count("caller"), count("endpoint"), count("cron")]).toEqual([2, 2, 1, 1]);
  });

  it("links symbol to caller and caller to the group's endpoints and crons", () => {
    const { edges } = graphLayout(DOWN);
    expect(edges).toContainEqual({ from: "s:a", to: "c:src/server.ts:9" });
    expect(edges).toContainEqual({ from: "s:b", to: "c:src/server.ts:9" });
    expect(edges).toContainEqual({ from: "c:src/x.ts:1", to: "e:GET /a" });
    expect(edges).toContainEqual({ from: "c:src/x.ts:1", to: "k:nightly" });
    expect(edges.filter((e) => e.to === "e:GET /a")).toHaveLength(2);
  });

  it("puts endpoints above crons in the last column and sizes the height by the longest column", () => {
    const { nodes, height } = graphLayout(DOWN);
    const last = nodes.filter((n) => n.kind === "endpoint" || n.kind === "cron");
    expect(last.map((n) => n.kind)).toEqual(["endpoint", "cron"]);
    expect(last[0]?.y).toBeLessThan(last[1]?.y ?? 0);
    expect(height).toBe(16 * 2 + 1 * 28);
  });

  it("returns no nodes for empty input", () => {
    const l = graphLayout([]);
    expect(l.nodes).toEqual([]);
    expect(l.edges).toEqual([]);
  });
});

describe("shortLabel", () => {
  it("cuts long labels and keeps short ones", () => {
    expect(shortLabel("abc", 5)).toBe("abc");
    expect(shortLabel("abcdefgh", 5)).toBe("abcd…");
  });
});
