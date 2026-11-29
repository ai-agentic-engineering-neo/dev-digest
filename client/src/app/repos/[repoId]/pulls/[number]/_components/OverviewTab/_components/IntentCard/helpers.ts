/* Pure rules of the intent card: how sources are grouped and why the confidence is what it is. */
import type { IntentSource, PrIntentRecord } from "@devdigest/shared";

export interface SourceGroups {
  used: IntentSource[];
  /** Absent, unreadable or over a limit. */
  missing: IntentSource[];
  /** Links the server never requests (other owners, other sites, private targets). */
  notFetched: IntentSource[];
}

export function groupSources(sources: readonly IntentSource[]): SourceGroups {
  return {
    used: sources.filter((s) => s.status === "used"),
    missing: sources.filter((s) => s.status !== "used" && s.status !== "not_fetched"),
    notFetched: sources.filter((s) => s.status === "not_fetched"),
  };
}

const UNLOADED: readonly IntentSource["status"][] = [
  "not_fetched",
  "not_found",
  "unavailable",
  "skipped_limit",
];

const isDocument = (s: IntentSource) => s.kind === "doc" || s.kind === "issue";

export type ConfidenceReason =
  | "full"
  | "descriptionOnly"
  | "linkedOnly"
  | "lowered"
  | "indirect";

/**
 * The server marks `description` as used only when it is substantive, so the
 * statuses are enough to tell why the confidence is what it is.
 */
export function confidenceReason(sources: readonly IntentSource[]): ConfidenceReason {
  const used = sources.filter((s) => s.status === "used");
  const described = used.some((s) => s.kind === "description");
  const documented = used.some(isDocument);
  if (!described && !documented) return "indirect";
  const unloaded = sources.some(
    (s) => (isDocument(s) || s.kind === "external") && UNLOADED.includes(s.status),
  );
  if (unloaded) return "lowered";
  if (described && documented) return "full";
  return described ? "descriptionOnly" : "linkedOnly";
}

/** Neither documentation nor a substantive description: only indirect data was there. */
export function isInferredFromIndirectData(
  record: Pick<PrIntentRecord, "confidence" | "sources">,
): boolean {
  return record.confidence === "low" && confidenceReason(record.sources) === "indirect";
}
