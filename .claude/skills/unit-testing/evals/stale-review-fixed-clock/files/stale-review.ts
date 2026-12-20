export interface Review {
  id: string;
  createdAt: Date;
  status: "open" | "merged" | "dismissed";
}

export const STALE_AFTER_DAYS = 7;

/** A review is stale when it is still open and was created 7 or more days ago. */
export function isReviewStale(review: Review): boolean {
  if (review.status !== "open") return false;
  const ageMs = Date.now() - review.createdAt.getTime();
  return ageMs >= STALE_AFTER_DAYS * 24 * 60 * 60 * 1000;
}
