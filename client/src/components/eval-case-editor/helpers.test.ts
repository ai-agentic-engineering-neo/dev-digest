import { describe, it, expect } from "vitest";
import {
  diffLineKind,
  appendSkeleton,
  diffFiles,
  fieldForErrorCode,
  findingSkeleton,
  initialForm,
  isDirty,
  durationSeconds,
  parseExpectationsJson,
  toCaseKind,
  toEditorTab,
  viewFromRun,
} from "./helpers";

const TWO_FILES = [
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -10,2 +12,3 @@",
  " keep",
  "+one",
  "+two",
  "-gone",
  "diff --git a/src/b.ts b/src/b.ts",
  "--- a/src/b.ts",
  "+++ b/src/b.ts",
  "@@ -1 +1 @@",
  "-old",
  "+new",
].join("\n");

describe("diffFiles", () => {
  it("lists each file with added and removed counts, headers not counted", () => {
    expect(diffFiles(TWO_FILES)).toEqual([
      { path: "src/a.ts", additions: 2, deletions: 1, hasHunk: true, firstNewLine: 12 },
      { path: "src/b.ts", additions: 1, deletions: 1, hasHunk: true, firstNewLine: 1 },
    ]);
  });

  it("reads a diff with only ---/+++ headers, and a file without a hunk", () => {
    expect(diffFiles("--- a/x.ts\n+++ b/x.ts\n")).toEqual([
      { path: "x.ts", additions: 0, deletions: 0, hasHunk: false, firstNewLine: 0 },
    ]);
    expect(diffFiles("")).toEqual([]);
  });
});

describe("findingSkeleton / appendSkeleton", () => {
  it("points at the first new-side line of the first hunk", () => {
    expect(findingSkeleton(TWO_FILES)).toEqual({
      file: "src/a.ts",
      start_line: 12,
      severity: "WARNING",
      category: "",
      title: "",
    });
  });

  it("is null when no file has a hunk", () => {
    expect(findingSkeleton("--- a/x\n+++ b/x\n")).toBeNull();
  });

  it("appends to a JSON array and leaves broken text alone", () => {
    const sk = { file: "a", start_line: 1 };
    expect(JSON.parse(appendSkeleton("[]", sk))).toEqual([sk]);
    expect(appendSkeleton("[oops", sk)).toBe("[oops");
  });
});

describe("parseExpectationsJson", () => {
  it("accepts a valid array", () => {
    expect(parseExpectationsJson('[{"file":"a.ts","start_line":3}]')).toEqual({
      ok: true,
      value: [{ file: "a.ts", start_line: 3 }],
    });
  });

  it("tells broken JSON from a schema error", () => {
    expect(parseExpectationsJson("[").ok).toBe(false);
    const bad = parseExpectationsJson('[{"file":"a.ts"}]');
    expect(bad).toMatchObject({ ok: false, kind: "schema" });
    expect(parseExpectationsJson("[]")).toMatchObject({ ok: false, kind: "schema" });
  });
});

describe("fieldForErrorCode", () => {
  it("maps codes to the field they name", () => {
    expect(fieldForErrorCode("invalid_diff")).toBe("diff");
    expect(fieldForErrorCode("case_diff_too_large")).toBe("diff");
    expect(fieldForErrorCode("expectation_not_in_diff")).toBe("expected");
    expect(fieldForErrorCode("validation_error")).toBe("expected");
    expect(fieldForErrorCode("not_configured")).toBeNull();
    expect(fieldForErrorCode(undefined)).toBeNull();
  });
});

describe("isDirty", () => {
  it("compares the form to its baseline", () => {
    const base = initialForm(null);
    expect(isDirty(base, { ...base })).toBe(false);
    expect(isDirty(base, { ...base, name: "x" })).toBe(true);
  });
});

describe("viewFromRun", () => {
  it("is null while running and an error when the run failed", () => {
    expect(viewFromRun({ status: "running", cases: [] })).toBeNull();
    expect(viewFromRun({ status: "failed", cases: [] })?.status).toBe("error");
  });

  it("reads the one case result", () => {
    expect(
      viewFromRun({ status: "done", cases: [{ status: "pass", expected_count: 1, predicted_count: 2, duration_ms: 900, cost_usd: 0.01 }] }),
    ).toEqual({ status: "pass", expected: 1, predicted: 2, durationMs: 900, costUsd: 0.01 });
  });
});

describe("toCaseKind / toEditorTab / durationSeconds", () => {
  it("narrows strings to a known value and formats seconds", () => {
    expect(toCaseKind("must_not_flag")).toBe("must_not_flag");
    expect(toCaseKind("other")).toBe("must_find");
    expect(toEditorTab("files")).toBe("files");
    expect(toEditorTab("meta")).toBe("meta");
    expect(toEditorTab("nope")).toBe("diff");
    expect(durationSeconds(1250)).toBe("1.3");
  });
});

describe("diffLineKind", () => {
  it("tells added, removed, header and context lines apart", () => {
    expect(["+a", "-a", "@@ -1 +1 @@", "+++ b/a.ts", "--- a/a.ts", " a"].map(diffLineKind)).toEqual([
      "add",
      "del",
      "hunk",
      "file",
      "file",
      "context",
    ]);
  });
});
