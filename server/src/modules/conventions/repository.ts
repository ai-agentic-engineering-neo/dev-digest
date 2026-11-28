import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  ConventionCandidate,
  ConventionCategory,
  ConventionScan,
  ConventionsList,
  ConventionStatus,
} from '@devdigest/shared';
import type { VerifiedCandidate } from './evidence.js';

/** Row shapes stay private to this file: callers only see the shared contracts. */
type RepoRow = typeof t.repos.$inferSelect;
type ConventionScanRow = typeof t.conventionScans.$inferSelect;
type ConventionRow = typeof t.conventions.$inferSelect;

function toConventionScan(row: ConventionScanRow): ConventionScan {
  return {
    id: row.id,
    sample_file_count: row.sampleFileCount,
    source_sha: row.sourceSha,
    model: row.model,
    created_at: row.createdAt.toISOString(),
  };
}

function toConventionCandidate(row: ConventionRow): ConventionCandidate {
  return {
    id: row.id,
    rule: row.rule,
    category: row.category as ConventionCategory,
    evidence_path: row.evidencePath ?? '',
    evidence_start_line: row.evidenceStartLine ?? 0,
    evidence_end_line: row.evidenceEndLine ?? 0,
    evidence_snippet: row.evidenceSnippet ?? '',
    confidence: row.confidence ?? 0,
    status: row.status as ConventionStatus,
  };
}

/** Case/whitespace-insensitive normalisation of `rule`, used for accepted-rule dedup (mirrors evidence.ts). */
function normalizeRule(rule: string): string {
  return rule.trim().toLowerCase().replace(/\s+/g, ' ');
}

export interface NewScan {
  sampleFileCount: number;
  sourceSha: string | null;
  model: string;
}

export interface ConventionPatch {
  rule?: string;
  status?: ConventionStatus;
}

/**
 * Conventions data-access. Owns `convention_scans` and `conventions`,
 * workspace- and repo-scoped throughout (same shape as `SkillsRepository`) so
 * a foreign-workspace/repo id never silently touches another tenant's row.
 */
export class ConventionsRepository {
  constructor(private db: Db) {}

  /** Repo lookup, scoped by workspace — the tenancy guard every route starts with. */
  async getRepo(workspaceId: string, repoId: string): Promise<RepoRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row;
  }

  /** The latest scan (or `undefined`) plus the repo's current candidates, for GET. */
  async latestScanAndCandidates(workspaceId: string, repoId: string): Promise<ConventionsList> {
    const [scanRow] = await this.db
      .select()
      .from(t.conventionScans)
      .where(and(eq(t.conventionScans.workspaceId, workspaceId), eq(t.conventionScans.repoId, repoId)))
      .orderBy(desc(t.conventionScans.createdAt))
      .limit(1);

    const candidateRows = await this.db
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)))
      .orderBy(desc(t.conventions.createdAt));

    return {
      scan: scanRow ? toConventionScan(scanRow) : null,
      candidates: candidateRows.map(toConventionCandidate),
    };
  }

  /**
   * The extraction transaction (spec Design → Extraction flow, step 5):
   * insert the scan row, drop the repo's pending/rejected candidates, insert
   * the newly verified candidates — skipping any that would duplicate an
   * already-`accepted` candidate's normalised rule. Accepted candidates are
   * never touched. Returns the fresh `ConventionsList`.
   */
  async replaceScan(
    workspaceId: string,
    repoId: string,
    scan: NewScan,
    verified: VerifiedCandidate[],
  ): Promise<ConventionsList> {
    return this.db.transaction(async (tx) => {
      const [scanRow] = await tx
        .insert(t.conventionScans)
        .values({
          workspaceId,
          repoId,
          sampleFileCount: scan.sampleFileCount,
          sourceSha: scan.sourceSha,
          model: scan.model,
        })
        .returning();

      const acceptedRows = await tx
        .select({ rule: t.conventions.rule })
        .from(t.conventions)
        .where(
          and(
            eq(t.conventions.workspaceId, workspaceId),
            eq(t.conventions.repoId, repoId),
            eq(t.conventions.status, 'accepted'),
          ),
        );
      const acceptedNormalized = new Set(acceptedRows.map((r) => normalizeRule(r.rule)));

      await tx
        .delete(t.conventions)
        .where(
          and(
            eq(t.conventions.workspaceId, workspaceId),
            eq(t.conventions.repoId, repoId),
            inArray(t.conventions.status, ['pending', 'rejected']),
          ),
        );

      const toInsert = verified.filter((c) => !acceptedNormalized.has(normalizeRule(c.rule)));
      if (toInsert.length > 0) {
        await tx.insert(t.conventions).values(
          toInsert.map((c) => ({
            workspaceId,
            repoId,
            scanId: scanRow!.id,
            rule: c.rule,
            category: c.category,
            evidencePath: c.evidence_path,
            evidenceStartLine: c.evidence_start_line,
            evidenceEndLine: c.evidence_end_line,
            evidenceSnippet: c.evidence_snippet,
            confidence: c.confidence,
            status: 'pending' as const,
          })),
        );
      }

      const candidateRows = await tx
        .select()
        .from(t.conventions)
        .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)))
        .orderBy(desc(t.conventions.createdAt));

      return {
        scan: toConventionScan(scanRow!),
        candidates: candidateRows.map(toConventionCandidate),
      };
    });
  }

  /** Edit one candidate's `rule` and/or `status`. Scoped; `undefined` means not found. */
  async updateOne(
    workspaceId: string,
    repoId: string,
    conventionId: string,
    patch: ConventionPatch,
  ): Promise<ConventionCandidate | undefined> {
    const [row] = await this.db
      .update(t.conventions)
      .set({
        ...(patch.rule !== undefined ? { rule: patch.rule } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
      })
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.id, conventionId),
        ),
      )
      .returning();
    return row ? toConventionCandidate(row) : undefined;
  }

  /** Bulk status update over `ids`, scoped. */
  async updateMany(
    workspaceId: string,
    repoId: string,
    ids: string[],
    status: ConventionStatus,
  ): Promise<void> {
    if (ids.length === 0) return;
    await this.db
      .update(t.conventions)
      .set({ status })
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          inArray(t.conventions.id, ids),
        ),
      );
  }
}
