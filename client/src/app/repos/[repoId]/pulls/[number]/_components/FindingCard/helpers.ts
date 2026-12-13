import type { FindingRecord } from "@devdigest/shared";

/** Format a finding's line range ("11" when single-line, else "11-15"). */
export function lineLabel(f: Pick<FindingRecord, "start_line" | "end_line">): string {
  return f.start_line === f.end_line ? `${f.start_line}` : `${f.start_line}-${f.end_line}`;
}

/** A finding can become an eval case once the reviewer has accepted or dismissed it. */
export function canTurnIntoCase(f: Pick<FindingRecord, "accepted_at" | "dismissed_at">): boolean {
  return !!f.accepted_at || !!f.dismissed_at;
}

/** The agent that owns the existing case, from the 409 `eval_case_exists` details; `null` when absent. */
export function existingCaseOwnerId(details: unknown): string | null {
  if (typeof details !== "object" || details === null) return null;
  const id = (details as { owner_id?: unknown }).owner_id;
  return typeof id === "string" && id !== "" ? id : null;
}
