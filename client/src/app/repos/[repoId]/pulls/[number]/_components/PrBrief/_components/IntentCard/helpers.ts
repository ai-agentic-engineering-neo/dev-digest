/* Pure domain helpers for the INTENT card (no React). */
import type { IntentSource } from "@devdigest/shared";
import { SOURCE_STATUS_ORDER } from "./constants";

/** Sources ordered by status (used → skipped); stable within a status. */
export function sortSources(sources: IntentSource[]): IntentSource[] {
  return sources
    .map((source, index) => ({ source, index }))
    .sort(
      (a, b) =>
        SOURCE_STATUS_ORDER.indexOf(a.source.status) - SOURCE_STATUS_ORDER.indexOf(b.source.status) ||
        a.index - b.index,
    )
    .map((x) => x.source);
}

/** How many sources the model actually used. */
export function usedSourceCount(sources: IntentSource[]): number {
  return sources.filter((s) => s.status === "used").length;
}
