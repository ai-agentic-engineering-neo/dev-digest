/* Pure helpers for the Prior PRs accordion (no React). */

/** `YYYY-MM-DD` part of an ISO timestamp. */
export function mergedDate(iso: string): string {
  return iso.slice(0, 10);
}
