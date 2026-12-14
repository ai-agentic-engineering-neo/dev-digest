import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import {
  parseExpectations,
  appendExpectation,
  SKELETON,
  WHOLE_DIFF,
  toInlineError,
  formatPath,
} from "./helpers";

describe("parseExpectations", () => {
  it("accepts a range expectation and a whole-diff expectation", () => {
    const text = JSON.stringify([
      { kind: "must_find", file: "a.ts", start_line: 1, end_line: 2 },
      { kind: "must_not_flag", scope: "whole_diff" },
    ]);
    // both shapes are valid
    expect(parseExpectations(text).ok).toBe(true);
  });

  it("reports broken JSON separately from a schema problem", () => {
    // not JSON at all
    expect(parseExpectations("[{")).toEqual({ ok: false, kind: "json" });
  });

  it("names the path of the first schema issue", () => {
    const res = parseExpectations(JSON.stringify([{ kind: "must_find", file: "a.ts", start_line: 0, end_line: 2 }]));
    // start_line 0 violates min(1); the badge must point at it
    expect(res).toMatchObject({ ok: false, kind: "schema", path: "[0].start_line" });
  });

  it("rejects a reversed range and an empty list", () => {
    const reversed = parseExpectations(
      JSON.stringify([{ kind: "must_find", file: "a.ts", start_line: 5, end_line: 2 }]),
    );
    // start_line > end_line is refused
    expect(reversed.ok).toBe(false);
    // an eval case needs at least one expectation
    expect(parseExpectations("[]").ok).toBe(false);
  });
});

describe("appendExpectation", () => {
  it("appends a skeleton to an existing list and keeps the result valid", () => {
    const base = JSON.stringify([WHOLE_DIFF]);
    const next = appendExpectation(base, SKELETON);
    // the new text parses and has two entries
    const parsed = parseExpectations(next);
    expect(parsed.ok && parsed.value.length).toBe(2);
  });

  it("starts a fresh list when the text is not valid JSON", () => {
    // garbage in → a single-item list out
    const parsed = parseExpectations(appendExpectation("nope", WHOLE_DIFF));
    expect(parsed.ok && parsed.value.length).toBe(1);
  });
});

describe("toInlineError", () => {
  it("blames the name field for a taken name", () => {
    // eval_case_name_taken is shown under Name
    expect(toInlineError(new ApiError("taken", 409, "eval_case_name_taken")).field).toBe("name");
  });

  it("uses details.field for invalid_case", () => {
    // 422 invalid_case names the offending field
    expect(toInlineError(new ApiError("bad", 422, "invalid_case", { field: "expectations" })).field).toBe(
      "expectations",
    );
  });

  it("formats an index path", () => {
    // array indexes render in brackets
    expect(formatPath([0, "file"])).toBe("[0].file");
  });
});
