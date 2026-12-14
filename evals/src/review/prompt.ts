/**
 * The review prompt for a case: fixed instruction + PR meta + diff with new-side line numbers.
 * It must never carry expectations, practices, rule ids or rule names — the skill under test is
 * the only source of rules.
 */

import type { ReviewCaseFile } from "./case-file.js";

const INSTRUCTION =
  "Review the pull request below. Report your findings as a JSON array and nothing else. " +
  "Each finding is an object with the keys: file, start_line, end_line, severity, title, rationale. " +
  "Line numbers are the new-side line numbers shown at the left of the diff. " +
  "Report an empty array [] when there is nothing to report.";

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Prefix added/context lines with their new-side number; removed lines get a blank gutter. */
export function numberDiff(diff: string): string {
  let next = 0;
  let inHunk = false;
  const out: string[] = [];
  for (const line of diff.replace(/\n$/, "").split("\n")) {
    const h = HUNK.exec(line);
    if (h) {
      next = Number(h[1]);
      inHunk = true;
      out.push(line);
    } else if (line.startsWith("diff --git")) {
      inHunk = false;
      out.push(line);
    } else if (!inHunk) {
      out.push(line);
    } else if (line.startsWith("-")) {
      out.push(`    | ${line}`);
    } else if (line.startsWith("+")) {
      out.push(`${next++}| ${line}`);
    } else {
      out.push(`${next++}| ${line}`);
    }
  }
  return out.join("\n");
}

export function buildReviewPrompt(c: Pick<ReviewCaseFile, "pr_meta" | "diff">): string {
  return [
    INSTRUCTION,
    "",
    `PR title: ${c.pr_meta.title}`,
    `PR description: ${c.pr_meta.description ?? "(none)"}`,
    "",
    "Diff:",
    "```diff",
    numberDiff(c.diff),
    "```",
  ].join("\n");
}
