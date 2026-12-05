/* Rules for the Smart Diff response, shared by its hook. */
import type { SmartDiff } from "@devdigest/shared";

/** How often the roles are asked again while the server has not stored the PR's files yet. */
export const SMART_DIFF_RETRY_MS = 2000;

/** How many answers in total before the tab settles on what it has. */
export const SMART_DIFF_MAX_ANSWERS = 5;

/**
 * Whether the response classifies every one of the PR's files. It does not
 * when the server answered before it stored the files of a just-synced PR.
 */
export function coversAllFiles(smartDiff: SmartDiff, paths: string[]): boolean {
  const classified = new Set(smartDiff.groups.flatMap((g) => g.files.map((f) => f.path)));
  return paths.every((p) => classified.has(p));
}

/** Delay before asking again, or false when the answer is complete or the retries are spent. */
export function smartDiffRetryDelay(
  smartDiff: SmartDiff | undefined,
  paths: string[],
  answers: number,
): number | false {
  if (!smartDiff || answers >= SMART_DIFF_MAX_ANSWERS) return false;
  return coversAllFiles(smartDiff, paths) ? false : SMART_DIFF_RETRY_MS;
}
