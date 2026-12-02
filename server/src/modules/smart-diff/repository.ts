import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';

/**
 * Smart Diff data access — the only layer here that touches Drizzle.
 *
 * ONE statement (one snapshot under READ COMMITTED): the PR row, its files and
 * the open-finding lines are read together, so `files_head_sha`, the file list
 * and `finding_lines` can never come from different revisions. Workspace
 * scoping is in the query (`pull_requests.workspace_id`); patches are not
 * selected.
 *
 * open finding = finding of the LATEST review per agent whose `head_sha` equals
 * the row's `files_head_sha` (NULL never matches), not accepted, not dismissed.
 * "Latest" (mirrored by the client): only `kind = 'review'` (a summary never
 * supersedes a review); one bucket per `agent_id` (all NULL agents share ONE bucket);
 * `created_at DESC, id DESC`; chosen BEFORE the SHA filter, so a newer review
 * of another revision hides older ones instead of resurrecting them.
 */

export interface StoredSmartDiffFile {
  path: string;
  additions: number;
  deletions: number;
  findingLines: number[];
}

export interface StoredSmartDiff {
  /** Revision the files belong to; null = unproven. */
  filesHeadSha: string | null;
  files: StoredSmartDiffFile[];
}

interface Row extends Record<string, unknown> {
  files_head_sha: string | null;
  path: string | null;
  additions: number | null;
  deletions: number | null;
  lines: number[] | null;
}

export class SmartDiffRepository {
  constructor(private readonly db: Db) {}

  /** `undefined` = no such PR in this workspace. */
  async findFiles(workspaceId: string, prId: string): Promise<StoredSmartDiff | undefined> {
    const rows = (await this.db.execute(sql`
      WITH pr AS (
        SELECT id, files_head_sha
        FROM pull_requests
        WHERE id = ${prId} AND workspace_id = ${workspaceId}
      ),
      latest AS (
        SELECT DISTINCT ON (r.agent_id) r.id, r.head_sha
        FROM reviews r
        JOIN pr ON r.pr_id = pr.id
        WHERE r.workspace_id = ${workspaceId} AND r.kind = 'review'
        ORDER BY r.agent_id, r.created_at DESC, r.id DESC
      ),
      fl AS (
        SELECT f.file, array_agg(DISTINCT f.start_line ORDER BY f.start_line) AS lines
        FROM findings f
        JOIN latest l ON f.review_id = l.id
        JOIN pr ON l.head_sha = pr.files_head_sha
        WHERE f.accepted_at IS NULL AND f.dismissed_at IS NULL
        GROUP BY f.file
      )
      SELECT pr.files_head_sha, pf.path, pf.additions, pf.deletions, fl.lines
      FROM pr
      LEFT JOIN pr_files pf ON pf.pr_id = pr.id
      LEFT JOIN fl ON fl.file = pf.path
    `)) as unknown as Row[];

    const first = rows[0];
    if (!first) return undefined;
    return {
      filesHeadSha: first.files_head_sha ?? null,
      files: rows.flatMap((r) =>
        r.path == null
          ? []
          : [
              {
                path: r.path,
                additions: r.additions ?? 0,
                deletions: r.deletions ?? 0,
                findingLines: (r.lines ?? []).map(Number),
              },
            ],
      ),
    };
  }
}
