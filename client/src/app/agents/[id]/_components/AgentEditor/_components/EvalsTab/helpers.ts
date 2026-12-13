import type { EvalCase } from "@devdigest/shared";

/** A case with no run yet reads "never run"; otherwise the expected and predicted counts of its last result.
    A must_not_flag case expects no finding: its expectations are regions to stay out of, not findings. */
export function caseResultLine(
  c: Pick<EvalCase, "kind" | "last_result">,
): { key: "never" } | { key: "ran"; values: { expected: number; got: number } } {
  const last = c.last_result;
  if (!last) return { key: "never" };
  const expected = c.kind === "must_not_flag" ? 0 : last.expected_count;
  return { key: "ran", values: { expected, got: last.predicted_count } };
}

/** What a case expects: `SEVERITY · category` of its first expectation, or "assert not flagged". */
export function expectationLabel(
  c: Pick<EvalCase, "kind" | "expected_output">,
): { key: "assertNot" } | { key: "expect"; values: { label: string } } {
  if (c.kind === "must_not_flag") return { key: "assertNot" };
  const first = c.expected_output[0];
  if (!first) return { key: "assertNot" };
  const label = [first.severity, first.category].filter((p) => !!p).join(" · ") || `${first.file}:${first.start_line}`;
  return { key: "expect", values: { label } };
}

/** A suite run needs at least one active (not draft) case. */
export function hasActiveCase(cases: readonly Pick<EvalCase, "status">[]): boolean {
  return cases.some((c) => c.status === "active");
}

/** A case still waiting for the user to confirm it. */
export function isDraftCase(c: Pick<EvalCase, "status">): boolean {
  return c.status === "draft";
}

export type CaseState = "pass" | "fail" | "idle";

/** How a case last ended: passed, failed, or no usable result (never run or errored). */
export function caseState(c: Pick<EvalCase, "last_result">): CaseState {
  const status = c.last_result?.status;
  return status === "pass" || status === "fail" ? status : "idle";
}

/** How many of the cases passed their last run. */
export function passingCount(cases: readonly Pick<EvalCase, "last_result">[]): number {
  return cases.filter((c) => caseState(c) === "pass").length;
}
