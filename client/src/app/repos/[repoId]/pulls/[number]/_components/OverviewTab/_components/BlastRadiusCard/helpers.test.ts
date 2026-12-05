import { describe, it, expect } from "vitest";
import type { BlastRadius } from "@devdigest/shared";
import {
  blastStats,
  callerHref,
  callerLabel,
  callerLimit,
  hasDownstream,
  impactedSymbols,
  isDefaultOpen,
  quietSymbolCount,
  reasonKey,
} from "./helpers";

const caller = { name: "start", file: "src/a b.ts", line: 9 };
const blast: BlastRadius = {
  changed_symbols: [
    { name: "f", file: "x.ts", kind: "function" },
    { name: "g", file: "y.ts", kind: "function" },
  ],
  downstream: [
    { symbol: "f", callers: [caller, { name: "o", file: "b.ts", line: 2 }], endpoints_affected: ["GET /a"], crons_affected: [] },
    { symbol: "g", callers: [caller], endpoints_affected: ["GET /a", "GET /b"], crons_affected: ["nightly"] },
  ],
  summary: "s",
};

describe("blast helpers", () => {
  it("counts unique callers, endpoints and crons", () => {
    expect(blastStats(blast)).toEqual({ symbols: 2, callers: 2, endpoints: 2, crons: 1 });
  });

  it("detects downstream callers", () => {
    expect(hasDownstream(blast)).toBe(true);
    expect(hasDownstream({ ...blast, downstream: [{ symbol: "f", callers: [], endpoints_affected: [], crons_affected: [] }] })).toBe(false);
  });

  it("maps reasons to message keys, with a fallback", () => {
    expect(reasonKey("no_data")).toBe("reason.no_data");
    expect(reasonKey(undefined)).toBe("reasonUnknown");
  });

  it("labels and links a caller at the PR head, or gives no link without a repo name", () => {
    expect(callerLabel(caller)).toBe("src/a b.ts:9");
    expect(callerHref("acme/api", "abc", caller)).toBe("https://github.com/acme/api/blob/abc/src/a%20b.ts#L9");
    expect(callerHref(null, "abc", caller)).toBeNull();
  });

  it("reads the caller limit", () => {
    expect(callerLimit(blast)).toBeNull();
    expect(callerLimit({ ...blast, caller_limit: 20 })).toBe(20);
  });

  it("opens only the first symbol section", () => {
    expect(isDefaultOpen(0)).toBe(true);
    expect(isDefaultOpen(1)).toBe(false);
  });

  it("splits symbols with callers from quiet ones, keeping order", () => {
    const quiet = { symbol: "q", callers: [], endpoints_affected: [], crons_affected: [] };
    const mixed = { ...blast, downstream: [...blast.downstream, quiet] };
    expect(impactedSymbols(mixed).map((d) => d.symbol)).toEqual(["f", "g"]);
    expect(quietSymbolCount(mixed)).toBe(1);
  });
});
