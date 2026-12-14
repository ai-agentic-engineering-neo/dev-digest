/** One deterministic check per expectation (REQ-11) plus the parseable-output gate (REQ-12). */

import type { DeterministicCheck } from "../dsl/case.js";
import type { CheckResult } from "../scoring/expect-comments.js";
import { anyMatch, type Expectation } from "../scoring/match.js";
import { parseFindings } from "./findings.js";

export const UNPARSEABLE = "unparseable output";

export function practiceText(e: Expectation): string {
  if ("scope" in e) return "must_not_flag whole diff";
  return `${e.kind} ${e.file}:${e.start_line}-${e.end_line}`;
}

function checkOne(e: Expectation, output: string): CheckResult {
  const findings = parseFindings(output);
  if (!findings) return { passed: false, evidence: UNPARSEABLE };
  const n = findings.length;
  if ("scope" in e) {
    return n === 0
      ? { passed: true, evidence: "no findings reported" }
      : { passed: false, evidence: `${n} finding(s) reported on a diff that should be clean` };
  }
  const hit = anyMatch(e, findings);
  if (e.kind === "must_find") {
    return hit
      ? { passed: true, evidence: "a finding overlaps the expected range" }
      : { passed: false, evidence: `no finding overlaps ${e.file}:${e.start_line}-${e.end_line} (${n} reported)` };
  }
  return hit
    ? { passed: false, evidence: `a finding overlaps the forbidden range ${e.file}:${e.start_line}-${e.end_line}` }
    : { passed: true, evidence: "no finding overlaps the range" };
}

export function expectationChecks(expectations: Expectation[]): DeterministicCheck[] {
  return expectations.map((e) => ({ practice: practiceText(e), check: (output: string) => checkOne(e, output) }));
}

/** Gate: the output must parse into a findings list. */
export function parseableGate(output: string): CheckResult {
  return parseFindings(output)
    ? { passed: true, evidence: "findings list parsed" }
    : { passed: false, evidence: UNPARSEABLE };
}
