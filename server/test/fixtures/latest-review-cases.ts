/**
 * The "latest review" rule of Smart Diff, shared by the server
 * (`pickLatestReviews`) and the client (`latestFindings`) tests. Pure data, no
 * imports: the client test reads this file by a relative path.
 *
 * Rule: from a newest-first list only `kind: 'review'` counts, one newest per
 * agent; reviews without an agent form one group of their own.
 */
export interface LatestReviewCase {
  name: string;
  /** Newest first. */
  reviews: { id: string; agentId: string | null; kind: 'review' | 'summary' }[];
  /** Ids of the picked reviews, in the order of `reviews`. */
  picked: string[];
}

export const LATEST_REVIEW_CASES: LatestReviewCase[] = [
  {
    name: 'takes the newest review of each agent',
    reviews: [
      { id: 'one-new', agentId: 'one', kind: 'review' },
      { id: 'two-new', agentId: 'two', kind: 'review' },
      { id: 'one-old', agentId: 'one', kind: 'review' },
      { id: 'two-old', agentId: 'two', kind: 'review' },
    ],
    picked: ['one-new', 'two-new'],
  },
  {
    name: 'shows only the newer of two reviews without an agent',
    reviews: [
      { id: 'orphan-new', agentId: null, kind: 'review' },
      { id: 'orphan-old', agentId: null, kind: 'review' },
    ],
    picked: ['orphan-new'],
  },
  {
    name: 'does not let a newer summary displace a review',
    reviews: [
      { id: 'one-summary', agentId: 'one', kind: 'summary' },
      { id: 'orphan-summary', agentId: null, kind: 'summary' },
      { id: 'one-review', agentId: 'one', kind: 'review' },
      { id: 'orphan-review', agentId: null, kind: 'review' },
    ],
    picked: ['one-review', 'orphan-review'],
  },
  {
    name: 'keeps two agents and the reviews without an agent side by side',
    reviews: [
      { id: 'one-new', agentId: 'one', kind: 'review' },
      { id: 'orphan-new', agentId: null, kind: 'review' },
      { id: 'two-new', agentId: 'two', kind: 'review' },
      { id: 'orphan-old', agentId: null, kind: 'review' },
      { id: 'one-old', agentId: 'one', kind: 'review' },
    ],
    picked: ['one-new', 'orphan-new', 'two-new'],
  },
  {
    name: 'picks nothing from an empty list',
    reviews: [],
    picked: [],
  },
];
