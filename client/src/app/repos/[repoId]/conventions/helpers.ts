/** Pure helpers of the conventions route. */

import type { ConventionCandidate, ConventionStatus } from "@devdigest/shared";
import { ApiError } from "@/lib/api";

/** `UpdateConventionInput.rule` limit of the API. */
export const RULE_MAX_CHARS = 500;

/** Error codes that have their own text in `messages/en/conventions.json` (`errors.*`). */
const KNOWN_ERROR_CODES = [
  "repo_not_cloned",
  "conventions_no_samples",
  "conventions_none_verified",
  "conventions_extraction_failed",
  "conventions_none_accepted",
  "convention_not_found",
  "config_error",
  "skill_name_taken",
] as const;

export type ConventionErrorKey = (typeof KNOWN_ERROR_CODES)[number] | "generic";

export function errorKey(error: unknown): ConventionErrorKey {
  const code = error instanceof ApiError ? error.code : undefined;
  return KNOWN_ERROR_CODES.find((known) => known === code) ?? "generic";
}

/** `path:start-end`, or `path:line` for a single line. */
export function evidenceLabel(
  c: Pick<ConventionCandidate, "evidence_path" | "start_line" | "end_line">,
): string {
  const lines = c.start_line === c.end_line ? `${c.start_line}` : `${c.start_line}-${c.end_line}`;
  return `${c.evidence_path}:${lines}`;
}

/** Clicking the active decision takes it back. */
export function nextStatus(
  current: ConventionStatus,
  clicked: "accepted" | "rejected",
): ConventionStatus {
  return current === clicked ? "pending" : clicked;
}

export function acceptedCount(items: readonly Pick<ConventionCandidate, "status">[]): number {
  return items.filter((c) => c.status === "accepted").length;
}
