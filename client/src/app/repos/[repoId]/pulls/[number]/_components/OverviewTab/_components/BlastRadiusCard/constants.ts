import type { BlastDegradedReason } from "@devdigest/shared";

/** Degraded reason → message key under `blast.reason`. */
export const REASON_KEY: Record<BlastDegradedReason, string> = {
  flag_off: "reason.flag_off",
  index_failed: "reason.index_failed",
  index_partial: "reason.index_partial",
  repo_too_large: "reason.repo_too_large",
  no_data: "reason.no_data",
};

/** Message key used when the response carries no (or an unknown) reason. */
export const UNKNOWN_REASON_KEY = "reasonUnknown";

/** Placeholder height while the map loads. */
export const SKELETON_HEIGHT = 120;

/** The two ways to read the map; the value is also the `blast.view` message key. */
export const BLAST_VIEWS = ["tree", "graph"] as const;
export type BlastView = (typeof BLAST_VIEWS)[number];

/** Only the first symbol section starts open. */
export const DEFAULT_OPEN_INDEX = 0;
