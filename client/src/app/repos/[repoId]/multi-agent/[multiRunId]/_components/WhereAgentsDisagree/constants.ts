import type { ConflictTake } from "@devdigest/shared";

/** Take kind (other than flagged) → message key under `runs.page.disagree.take`. */
export const TAKE_LABEL_KEY: Record<Exclude<ConflictTake["kind"], "flagged">, string> = {
  not_flagged: "notFlagged",
  failed: "failed",
  cancelled: "cancelled",
  running: "running",
  deleted: "deleted",
};
