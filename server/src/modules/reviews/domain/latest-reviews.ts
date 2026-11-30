/**
 * The reviews that count as "latest": from a newest-first list only
 * `kind: 'review'`, one newest per agent; reviews without an agent form one
 * group of their own. Input order is kept. The client's `latestFindings` holds
 * the same rule; both are tested against `test/fixtures/latest-review-cases.ts`.
 */
export function pickLatestReviews<T extends { agentId: string | null; kind: 'review' | 'summary' }>(
  newestFirst: readonly T[],
): T[] {
  const seen = new Set<string | null>();
  return newestFirst.filter((review) => {
    if (review.kind !== 'review') return false;
    const group = review.agentId ?? null;
    if (seen.has(group)) return false;
    seen.add(group);
    return true;
  });
}
