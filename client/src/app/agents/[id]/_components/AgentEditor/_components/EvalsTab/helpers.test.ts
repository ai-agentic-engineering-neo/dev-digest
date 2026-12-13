import { describe, it, expect } from "vitest";
import { caseState, passingCount, caseResultLine, expectationLabel, hasActiveCase, isDraftCase } from "./helpers";

describe("caseResultLine", () => {
  it("is never for a case without a result, counts otherwise", () => {
    expect(caseResultLine({ kind: "must_find", last_result: null })).toEqual({ key: "never" });
    const last = { expected_count: 2, predicted_count: 1 } as never;
    expect(caseResultLine({ kind: "must_find", last_result: last })).toEqual({ key: "ran", values: { expected: 2, got: 1 } });
  });

  it("expects zero findings for a must_not_flag case", () => {
    const last = { expected_count: 1, predicted_count: 0 } as never;
    expect(caseResultLine({ kind: "must_not_flag", last_result: last })).toEqual({ key: "ran", values: { expected: 0, got: 0 } });
  });
});

describe("expectationLabel", () => {
  it("uses severity and category, falling back to the location", () => {
    const base = { kind: "must_find" as const };
    expect(expectationLabel({ ...base, expected_output: [{ file: "a.ts", start_line: 3, severity: "CRITICAL", category: "security" }] })).toEqual({
      key: "expect",
      values: { label: "CRITICAL · security" },
    });
    expect(expectationLabel({ ...base, expected_output: [{ file: "a.ts", start_line: 3 }] })).toEqual({
      key: "expect",
      values: { label: "a.ts:3" },
    });
  });

  it("asserts nothing is flagged for a must_not_flag case", () => {
    expect(expectationLabel({ kind: "must_not_flag", expected_output: [{ file: "a.ts", start_line: 1 }] })).toEqual({ key: "assertNot" });
  });
});

describe("hasActiveCase", () => {
  it("ignores drafts", () => {
    expect(hasActiveCase([{ status: "draft" }])).toBe(false);
    expect(hasActiveCase([{ status: "draft" }, { status: "active" }])).toBe(true);
    expect(hasActiveCase([])).toBe(false);
  });
});

describe("isDraftCase", () => {
  it("is true only for a draft", () => {
    expect(isDraftCase({ status: "draft" })).toBe(true);
    expect(isDraftCase({ status: "active" })).toBe(false);
  });
});

describe("caseState / passingCount", () => {
  it("maps the last result to pass, fail or idle and counts the passes", () => {
    const pass = { last_result: { status: "pass" } as never };
    const fail = { last_result: { status: "fail" } as never };
    const error = { last_result: { status: "error" } as never };
    const never = { last_result: null };
    expect([pass, fail, error, never].map(caseState)).toEqual(["pass", "fail", "idle", "idle"]);
    expect(passingCount([pass, fail, error, never, pass])).toBe(2);
  });
});
