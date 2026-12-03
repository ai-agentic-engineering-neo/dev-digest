import { describe, it, expect } from "vitest";
import type { BlastCallerHop } from "@devdigest/shared";
import { isCapped, nestCallers, symbolsWithoutCallers } from "./helpers";

const hop = (name: string, depth: number, via: string, file = `${name}.ts`): BlastCallerHop => ({
  name,
  file,
  line: 1,
  depth,
  via,
});

describe("nestCallers", () => {
  it("nests deeper callers under the direct caller they go through, keeps server order, orphans last", () => {
    const out = nestCallers([
      hop("a", 1, "root"),
      hop("lost", 2, "nobody"),
      hop("b", 1, "root"),
      hop("a2", 2, "a"),
    ]);
    expect(out.map((n) => [n.caller.name, n.children.map((c) => c.name)])).toEqual([
      ["a", ["a2"]],
      ["b", []],
      ["lost", []],
    ]);
  });

  it("attaches to the first of several direct callers sharing a name", () => {
    const out = nestCallers([hop("dup", 1, "r", "x.ts"), hop("dup", 1, "r", "y.ts"), hop("child", 2, "dup")]);
    expect(out[0]!.children.map((c) => c.name)).toEqual(["child"]);
    expect(out[1]!.children).toEqual([]);
  });
});

describe("symbolsWithoutCallers / isCapped", () => {
  it("counts distinct changed symbol names missing from downstream", () => {
    const changed = [
      { name: "a", file: "f.ts", kind: "function" },
      { name: "a", file: "g.ts", kind: "function" },
      { name: "b", file: "f.ts", kind: "function" },
    ];
    const downstream = [{ symbol: "a", callers: [], endpoints_affected: [], crons_affected: [], rank: 1 }];
    expect(symbolsWithoutCallers(changed, downstream)).toBe(1);
  });
  it("is capped only at or above the max", () => {
    expect(isCapped({ callers: [hop("a", 1, "r")] }, 1)).toBe(true);
    expect(isCapped({ callers: [hop("a", 1, "r")] }, 2)).toBe(false);
  });
});
