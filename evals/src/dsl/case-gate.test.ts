import { describe, expect, it } from "vitest";
import { evaluateChecks } from "./evaluate.js";
import { expectationChecks, parseableGate } from "../review/checks.js";

const checks = expectationChecks([
  { kind: "must_find", file: "src/a.ts", start_line: 1, end_line: 1 },
  { kind: "must_not_flag", file: "src/a.ts", start_line: 9, end_line: 9 },
]);

describe("evaluateChecks", () => {
  it("records every check failed as unparseable and flags the gate when output is prose", () => {
    const r = evaluateChecks({ checks, gate: parseableGate }, "I found a problem on line 1");
    // the judge must be skipped
    expect(r.gateFailed).toBe(true);
    // all checks fail with the gate reason, even the must_not_flag that would pass on []
    expect(r.checks.map((c) => [c.passed, c.evidence])).toEqual([
      [false, "unparseable output"],
      [false, "unparseable output"],
    ]);
  });

  it("runs the checks normally when the gate passes", () => {
    const r = evaluateChecks(
      { checks, gate: parseableGate },
      '[{"file":"src/a.ts","start_line":1,"end_line":1}]',
    );
    // gate open
    expect(r.gateFailed).toBe(false);
    // must_find passes, must_not_flag passes (line 9 untouched)
    expect(r.checks.map((c) => c.passed)).toEqual([true, true]);
  });

  it("behaves as before when no gate is set", () => {
    const r = evaluateChecks({ checks }, "prose");
    // no gate means no gate failure; the checks report their own result
    expect(r.gateFailed).toBe(false);
    // the must_find fails with its own evidence, which is also "unparseable output" via the check
    expect(r.checks[0].passed).toBe(false);
  });

  it("still fails a gated case that has no checks", () => {
    const r = evaluateChecks({ gate: parseableGate }, "prose");
    // one synthetic failed entry keeps the failure visible
    expect(r.checks).toHaveLength(1);
    expect(r.checks[0].passed).toBe(false);
  });
});
