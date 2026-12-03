import type { BlastDegradedReason } from "@devdigest/shared";

/** Reasons where Resync can help (not when repo-intel is turned off). */
export const RESYNCABLE: ReadonlySet<BlastDegradedReason> = new Set<BlastDegradedReason>([
  "index_failed",
  "index_partial",
  "repo_too_large",
  "no_data",
]);
