import type { ConventionCandidate, ConventionList } from "@devdigest/shared";

/** How many candidates the user accepted (they go into the skill). */
export function countAccepted(items: readonly ConventionCandidate[]): number {
  return items.filter((c) => c.status === "accepted").length;
}

/** True before the first extraction: nothing stored and no scan time. */
export function isNeverScanned(list: ConventionList): boolean {
  return list.scanned_at == null && list.items.length === 0;
}
