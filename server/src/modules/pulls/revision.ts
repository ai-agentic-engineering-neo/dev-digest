import type { PrDetail } from '@devdigest/shared';
import { COMMITS_PAGE_LIMIT } from './constants.js';

/**
 * SHA ↔ patch proof (AD5.2). The adapter fetches `pulls.get` (head_sha,
 * files_count), then files, then commits as separate calls, so a push in
 * between can mix revisions. The fetched files are attributed to
 * `detail.head_sha` only when:
 *  - the LAST commit (fetched after the files) equals `detail.head_sha`;
 *  - the commit list is not at the page cap (it may be truncated);
 *  - the file list is complete (`files.length === files_count`).
 * Otherwise NULL: consumers treat an unproven revision as "never inline".
 */
export function proveFilesRevision(
  detail: Pick<PrDetail, 'head_sha' | 'commits' | 'files' | 'files_count'>,
): string | null {
  const { head_sha: head, commits, files, files_count: filesCount } = detail;
  if (!head) return null;
  if (commits.length === 0 || commits.length >= COMMITS_PAGE_LIMIT) return null;
  if (commits[commits.length - 1]!.sha !== head) return null;
  if (files.length !== filesCount) return null;
  return head;
}
