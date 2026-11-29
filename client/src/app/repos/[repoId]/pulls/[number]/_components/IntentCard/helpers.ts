import type { IntentChangeType, IntentConfidence, IntentRiskKind, IntentSource, PrIntentRecord } from "@devdigest/shared";
import { SOURCE_LINK_HOST } from "./constants";

/** A source link is rendered only for an `https://github.com/…` URL. */
export function isSafeSourceUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === SOURCE_LINK_HOST;
  } catch {
    return false;
  }
}

/** A stored record of a classification that failed (it carries no intent text). */
export function isFailedIntent(record: Pick<PrIntentRecord, "status">): boolean {
  return record.status === "failed";
}

/** Message key (under `intent`) of the confidence badge. */
export function confidenceKey(confidence: IntentConfidence): string {
  return `confidence.${confidence}`;
}

/** Message key (under `intent`) of the change-type chip. */
export function changeTypeKey(type: IntentChangeType): string {
  return `changeType.${type}`;
}

/** Message key (under `intent`) of a source's kind label. */
export function sourceKindKey(source: IntentSource): string {
  return `sourceKind.${source.kind}`;
}

/** Message key of a source's fetch state. */
export function sourceStateKey(source: IntentSource): "fetched" | "notFetched" {
  return source.fetched ? "fetched" : "notFetched";
}

/** The running total is worth showing only when it differs from the last call's cost. */
export function showTotalCost(record: Pick<PrIntentRecord, "cost_usd" | "total_cost_usd">): boolean {
  return record.cost_usd != null && record.total_cost_usd > record.cost_usd;
}

/** Message key (under `intent`) of a risk-area kind. */
export function riskKindKey(kind: IntentRiskKind): string {
  return `riskKind.${kind}`;
}

/** The paths a risk area cites, for its tooltip. */
export function riskTitlePaths(paths: readonly string[]): string {
  return paths.join(", ");
}

/** Whether either scope list has an item; both empty hides the scope grid. */
export function hasScope(record: Pick<PrIntentRecord, "in_scope" | "out_of_scope">): boolean {
  return record.in_scope.length > 0 || record.out_of_scope.length > 0;
}

/** Whether the record has risk areas; none hides the whole Risk areas block. */
export function hasRiskAreas(record: Pick<PrIntentRecord, "risk_areas">): boolean {
  return record.risk_areas.length > 0;
}
