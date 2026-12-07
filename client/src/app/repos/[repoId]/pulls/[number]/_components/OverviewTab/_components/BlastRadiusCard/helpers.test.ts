import { describe, it, expect } from "vitest";
import type { BlastRadius } from "@devdigest/shared";
import { blastStats, callerHref, linkSha } from "./helpers";

/** The contract grows `indexed_sha` (and `degraded`, `reason`) in plan step 3. */
type Blast = BlastRadius & { indexed_sha?: string | null };

const sym = (name: string) => ({ name, file: "src/helpers.ts", kind: "function" });

/* The same numbers as the server tests (blast-domain.test.ts):
   3 changed symbols, 5 callers, 2 distinct endpoints (one shared), 1 cron. */
const BLAST: Blast = {
  changed_symbols: [sym("helper"), sym("other"), sym("lonely")],
  downstream: [
    {
      symbol: "helper",
      callers: [
        { name: "runA", file: "src/a.ts", line: 10 },
        { name: "runB", file: "src/b.ts", line: 20 },
      ],
      endpoints_affected: ["GET /x", "POST /y"],
      crons_affected: ["nightly"],
    },
    {
      symbol: "other",
      callers: [
        { name: "runA", file: "src/a.ts", line: 11 },
        { name: "runC", file: "src/c.ts", line: 30 },
        { name: "runD", file: "src/d.ts", line: 40 },
      ],
      endpoints_affected: ["GET /x"],
      crons_affected: ["nightly"],
    },
  ],
  summary: "3 changed symbols · 5 callers · 2 endpoints · 1 cron",
  indexed_sha: "abc",
};

describe("blastStats", () => {
  it("counts changed symbols, summed callers, and unique endpoints and crons", () => {
    expect(blastStats(BLAST)).toEqual({ symbols: 3, callers: 5, endpoints: 2, crons: 1 });
  });

  it("is all zeros for an empty answer", () => {
    expect(blastStats({ changed_symbols: [], downstream: [], summary: "" })).toEqual({
      symbols: 0,
      callers: 0,
      endpoints: 0,
      crons: 0,
    });
  });
});

describe("linkSha", () => {
  it("takes the indexed sha, and the PR head sha when there is none", () => {
    expect(linkSha(BLAST, "head1")).toBe("abc");
    expect(linkSha({ ...BLAST, indexed_sha: null }, "head1")).toBe("head1");
    const { indexed_sha: _dropped, ...noSha } = BLAST;
    expect(linkSha(noSha, "head1")).toBe("head1");
  });
});

describe("callerHref", () => {
  const caller = { name: "runA", file: "src/a.ts", line: 12 };

  it("points at the file on GitHub at the sha and line, not at the diff", () => {
    expect(callerHref("o/r", "abc", caller)).toBe("https://github.com/o/r/blob/abc/src/a.ts#L12");
  });

  it("encodes each path segment but keeps the slashes", () => {
    expect(callerHref("o/r", "abc", { ...caller, file: "src/my dir/a b.ts" })).toBe(
      "https://github.com/o/r/blob/abc/src/my%20dir/a%20b.ts#L12",
    );
  });

  it("is null without the repository name", () => {
    expect(callerHref(null, "abc", caller)).toBeNull();
    expect(callerHref(undefined, "abc", caller)).toBeNull();
    expect(callerHref("", "abc", caller)).toBeNull();
  });
});
