import { describe, it, expect } from "vitest";
import { caseResultLine, expectationLabel, hasActiveCase, isDraftCase } from "./helpers";

describe("caseResultLine", () => {
  it("is never for a case without a result, counts otherwise", () => {
    expect(caseResultLine({ last_result: null })).toEqual({ key: "never" });
    const last = { expected_count: 2, predicted_count: 1 } as never;
    expect(caseResultLine({ last_result: last })).toEqual({ key: "ran", values: { expected: 2, got: 1 } });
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
