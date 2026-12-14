import type { FindingRecord } from "@devdigest/shared";

export type EvalDisabledReason = "notActedOn" | "noAgent" | "agentMissing";

/** Why "Turn into eval case" is unavailable, or null when it can be used. */
export function evalDisabledReason(input: {
  finding: Pick<FindingRecord, "accepted_at" | "dismissed_at">;
  agentId: string | null;
  agentFound: boolean;
}): EvalDisabledReason | null {
  if (!input.finding.accepted_at && !input.finding.dismissed_at) return "notActedOn";
  if (!input.agentId) return "noAgent";
  if (!input.agentFound) return "agentMissing";
  return null;
}
