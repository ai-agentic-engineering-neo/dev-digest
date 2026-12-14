import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { buildReviewPrompt, numberDiff } from "./prompt.js";
import { loadCaseFiles } from "./case-file.js";
import { EVAL_SKILLS_DIR } from "../artifacts/paths.js";

const diff = ["diff --git a/a.ts b/a.ts", "--- a/a.ts", "+++ b/a.ts", "@@ -3,3 +10,3 @@", " ctx", "-old", "+new", " tail", ""].join("\n");

describe("numberDiff", () => {
  it("numbers context and added lines on the new side, leaves removed lines unnumbered", () => {
    // new side starts at 10: ctx=10, new=11, tail=12; the removed line has a blank gutter
    expect(numberDiff(diff).split("\n").slice(4)).toEqual(["10|  ctx", "    | -old", "11| +new", "12|  tail"]);
  });
});

describe("buildReviewPrompt", () => {
  it("carries the PR meta, the JSON keys and the numbered diff", () => {
    const p = buildReviewPrompt({ pr_meta: { title: "My title", description: null }, diff });
    // title, null description placeholder, finding keys and a numbered line are all present
    expect(p).toContain("PR title: My title");
    expect(p).toContain("PR description: (none)");
    expect(p).toContain("start_line, end_line, severity, title, rationale");
    expect(p).toContain("11| +new");
  });

  it("never leaks expectations, practices, rule ids or rule names for the committed cases", () => {
    const cases = loadCaseFiles(join(EVAL_SKILLS_DIR, "test-skill", "cases"));
    for (const c of cases) {
      const p = buildReviewPrompt(c);
      // no rule id (R1-R4), rule name, expectation vocabulary or practice text
      expect(p).not.toMatch(/\bR[1-4]\b/);
      expect(p).not.toMatch(/floating promise|swallowed error|drops the cause|do not flag|must_find|must_not_flag/i);
      for (const practice of c.practices ?? []) expect(p).not.toContain(practice);
    }
  });
});
