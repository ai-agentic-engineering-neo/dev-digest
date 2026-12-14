import type { EvalCase } from "@devdigest/shared";

/** "CRITICAL · security" for a range expectation, "empty []" for an expect-no-findings case. */
export function caseTag(c: Pick<EvalCase, "expectations">): string {
  const first = c.expectations[0];
  if (!first || "scope" in first) return "empty []";
  return [first.severity, first.category].filter(Boolean).join(" · ");
}
