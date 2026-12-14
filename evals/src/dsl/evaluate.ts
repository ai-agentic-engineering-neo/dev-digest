/**
 * Deterministic tier of a quality case, kept free of vitest/model imports so it is unit-testable.
 * The optional `gate` runs first: when it fails, every check is recorded failed with the gate's
 * evidence and the caller must skip the judge.
 */

import type { CheckResult } from "../scoring/expect-comments.js";
import type { CheckOutcome } from "../logging/log.js";

export interface EvaluableCase {
  checks?: { practice: string; check: (output: string) => CheckResult }[];
  gate?: (output: string) => CheckResult;
}

export interface EvaluatedChecks {
  checks: CheckOutcome[];
  gateFailed: boolean;
}

export function evaluateChecks(c: EvaluableCase, output: string): EvaluatedChecks {
  const gate = c.gate?.(output);
  if (gate && !gate.passed) {
    const reason = gate.evidence || "unparseable output";
    const checks = (c.checks ?? []).map((d) => ({ practice: d.practice, passed: false, evidence: reason }));
    // A gated case with no checks must still fail, so the failure is recorded under its own entry.
    if (checks.length === 0) checks.push({ practice: "[gate] output is parseable", passed: false, evidence: reason });
    return { checks, gateFailed: true };
  }
  return { checks: (c.checks ?? []).map((d) => ({ practice: d.practice, ...d.check(output) })), gateFailed: false };
}
