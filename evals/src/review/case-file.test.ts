import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadCaseFiles } from "./case-file.js";
import { EVAL_SKILLS_DIR } from "../artifacts/paths.js";

const cases = loadCaseFiles(join(EVAL_SKILLS_DIR, "test-skill", "cases"));
const byName = new Map(cases.map((c) => [c.name, c]));

describe("committed test-skill case files", () => {
  it("holds exactly the nine named cases", () => {
    // the four AC-06 cases plus five added later, nothing more
    expect([...byName.keys()].sort()).toEqual([
      "catch-returns-fallback",
      "floating-promise-in-service",
      "foreach-async-callback",
      "intentional-void-and-clean-catch",
      "preexisting-code-untouched",
      "rethrow-drops-cause",
      "swallowed-catch",
      "test-file-ignored",
      "then-without-catch",
    ]);
  });

  it("has the expectation kinds of the AC-06 table", () => {
    const kinds = (n: string) => byName.get(n)!.expectations.map((e) => ("scope" in e ? "whole_diff" : e.kind));
    // each rule case has one must_find
    expect(kinds("floating-promise-in-service")).toEqual(["must_find"]);
    // the swallowed-catch case has one must_find
    expect(kinds("swallowed-catch")).toEqual(["must_find"]);
    // the rethrow case has one must_find
    expect(kinds("rethrow-drops-cause")).toEqual(["must_find"]);
    // the do-not-flag case expects no findings on the whole diff
    expect(kinds("intentional-void-and-clean-catch")).toEqual(["whole_diff"]);
    // the added must_find cases have one must_find each
    for (const n of ["foreach-async-callback", "then-without-catch", "catch-returns-fallback"]) {
      expect(kinds(n)).toEqual(["must_find"]);
    }
    // the untouched-code and test-file cases expect no findings on the whole diff
    for (const n of ["preexisting-code-untouched", "test-file-ignored"]) {
      expect(kinds(n)).toEqual(["whole_diff"]);
    }
  });

  it("lists practices only in the four semantic cases", () => {
    const withPractices = cases.filter((c) => c.practices?.length).map((c) => c.name).sort();
    // the other four cases make no judge call
    expect(withPractices).toEqual(["catch-returns-fallback", "foreach-async-callback", "rethrow-drops-cause", "swallowed-catch"]);
  });
});
