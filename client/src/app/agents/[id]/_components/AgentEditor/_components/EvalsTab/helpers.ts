import type { EvalCase } from "@devdigest/shared";

/** Cases whose last run passed. */
export function passingCount(cases: readonly Pick<EvalCase, "last_result">[]): number {
  return cases.filter((c) => c.last_result?.status === "passed").length;
}
