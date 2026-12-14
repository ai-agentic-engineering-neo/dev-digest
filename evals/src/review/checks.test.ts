import { describe, expect, it } from "vitest";
import { expectationChecks, parseableGate, practiceText } from "./checks.js";

const out = (...ranges: [number, number][]) =>
  JSON.stringify(ranges.map(([s, e]) => ({ file: "src/a.ts", start_line: s, end_line: e })));

const [mustFind] = expectationChecks([{ kind: "must_find", file: "src/a.ts", start_line: 12, end_line: 14 }]);
const [mustNot] = expectationChecks([{ kind: "must_not_flag", file: "src/a.ts", start_line: 12, end_line: 14 }]);
const [whole] = expectationChecks([{ kind: "must_not_flag", scope: "whole_diff" }]);

describe("expectationChecks", () => {
  it("names each check by its expectation", () => {
    // practice texts used as record keys
    expect(mustFind.practice).toBe("must_find src/a.ts:12-14");
    expect(whole.practice).toBe("must_not_flag whole diff");
    expect(practiceText({ kind: "must_not_flag", file: "x.ts", start_line: 1, end_line: 2 })).toBe("must_not_flag x.ts:1-2");
  });

  it("must_find passes only when a finding overlaps", () => {
    // overlapping finding passes
    expect(mustFind.check(out([14, 20])).passed).toBe(true);
    // a finding outside the range fails
    expect(mustFind.check(out([20, 21])).passed).toBe(false);
  });

  it("range must_not_flag passes only when nothing overlaps", () => {
    // no overlap passes
    expect(mustNot.check(out([1, 2])).passed).toBe(true);
    // overlap fails
    expect(mustNot.check(out([13, 13])).passed).toBe(false);
  });

  it("whole_diff must_not_flag passes only on an empty findings list", () => {
    // [] passes
    expect(whole.check("[]").passed).toBe(true);
    // any finding fails
    expect(whole.check(out([1, 1])).passed).toBe(false);
  });

  it("every check fails with 'unparseable output' on prose", () => {
    // a reply with no findings list never passes by accident
    for (const c of [mustFind, mustNot, whole]) {
      expect(c.check("no json here")).toEqual({ passed: false, evidence: "unparseable output" });
    }
  });
});

describe("parseableGate", () => {
  it("passes a findings list and fails prose", () => {
    // parseable output passes
    expect(parseableGate("[]").passed).toBe(true);
    // prose fails with the gate reason
    expect(parseableGate("nope")).toEqual({ passed: false, evidence: "unparseable output" });
  });
});
