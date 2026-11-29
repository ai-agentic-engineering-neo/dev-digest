/** Skill usage statistics, based on the runs that had the skill in the prompt. */

export const STATS_WINDOW_DAYS = 30;

export function statsWindowStart(now: Date): Date {
  return new Date(now.getTime() - STATS_WINDOW_DAYS * 24 * 60 * 60 * 1000);
}

/** A 0..1 fraction, or null when there is no data to divide by. */
export function fraction(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

/** Findings of one skill in one category. */
export interface FindingTally {
  skillId: string;
  category: string;
  total: number;
  accepted: number;
  dismissed: number;
}

export interface FindingSummary {
  total: number;
  /** accepted / (accepted + dismissed); null when no finding was decided. */
  acceptRate: number | null;
  /** Largest category first. */
  byCategory: { category: string; count: number }[];
}

export function summarizeFindings(tallies: FindingTally[]): FindingSummary {
  let total = 0;
  let accepted = 0;
  let dismissed = 0;
  for (const tally of tallies) {
    total += tally.total;
    accepted += tally.accepted;
    dismissed += tally.dismissed;
  }
  const byCategory = tallies
    .map((tally) => ({ category: tally.category, count: tally.total }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
  return { total, acceptRate: fraction(accepted, accepted + dismissed), byCategory };
}
