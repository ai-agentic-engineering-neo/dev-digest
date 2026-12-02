import type { Container } from '../../platform/container.js';
import type { UnifiedDiff } from '@devdigest/shared';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import * as schema from '../../db/schema.js';
import type { ReviewRepository, PullRow } from './repository.js';

/** A diff together with the revision it represents (null = unproven). */
export interface LoadedDiff {
  diff: UnifiedDiff;
  headSha: string | null;
}

/**
 * Load the unified diff for a PR. Prefers a real `git diff base...head`; falls
 * back to assembling a synthetic unified diff from the persisted pr_files
 * patches (so the reviewer works even before a clone completes / in tests).
 *
 * `headSha` is the revision actually diffed: the git path diffs `pull.headSha`;
 * the fallback uses the `files_head_sha` read in the same statement as the rows.
 */
export async function loadDiff(
  container: Container,
  repo: ReviewRepository,
  workspaceId: string,
  pull: PullRow,
  repoRow: typeof schema.repos.$inferSelect,
): Promise<LoadedDiff> {
  try {
    const diff = await container.git.diff(
      { owner: repoRow.owner, name: repoRow.name },
      pull.base,
      pull.headSha,
    );
    if (diff.files.length > 0) return { diff, headSha: pull.headSha };
  } catch {
    /* fall through to pr_files reconstruction */
  }
  return diffFromPrFiles(repo, workspaceId, pull.id);
}

/** Reconstruct a UnifiedDiff from persisted pr_files patches (+ their revision). */
export async function diffFromPrFiles(
  repo: ReviewRepository,
  workspaceId: string,
  prId: string,
): Promise<LoadedDiff> {
  const { filesHeadSha, files } = await repo.getPrFilesWithRevision(workspaceId, prId);
  const parts: string[] = [];
  for (const f of files) {
    if (!f.patch) continue;
    parts.push(`diff --git a/${f.path} b/${f.path}`);
    parts.push(`--- a/${f.path}`);
    parts.push(`+++ b/${f.path}`);
    parts.push(f.patch);
  }
  return { diff: parseUnifiedDiff(parts.join('\n')), headSha: filesHeadSha };
}
