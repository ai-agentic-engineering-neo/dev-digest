import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { ConventionStatus } from '@devdigest/shared';
import type { DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ConventionRecord, RepoTarget } from './domain.js';
import type { ConventionPatch, ConventionsRepository, NewConvention } from './ports.js';

type ConventionRow = typeof t.conventions.$inferSelect;

/** Rows never leave this file. */
function rowToRecord(row: ConventionRow): ConventionRecord {
  return {
    id: row.id,
    // Extracted rows always carry a repo; the column is nullable for legacy reasons.
    repoId: row.repoId ?? '',
    rule: row.rule,
    category: row.category,
    evidencePath: row.evidencePath ?? '',
    evidenceSnippet: row.evidenceSnippet ?? '',
    evidenceStartLine: row.evidenceStartLine,
    evidenceEndLine: row.evidenceEndLine,
    headSha: row.headSha,
    confidence: row.confidence ?? 0,
    status: row.status as ConventionStatus,
    createdAt: row.createdAt,
  };
}

/** pending → accepted → rejected. */
const STATUS_ORDER = sql`case ${t.conventions.status} when 'pending' then 0 when 'accepted' then 1 else 2 end`;

/** Infrastructure ring: the only code that knows the `conventions` table. Every query is workspace-scoped. */
export class DrizzleConventionsRepository implements ConventionsRepository {
  constructor(private readonly db: DbOrTx) {}

  async findRepo(workspaceId: string, repoId: string): Promise<RepoTarget | null> {
    const [row] = await this.db
      .select({
        id: t.repos.id,
        owner: t.repos.owner,
        name: t.repos.name,
        fullName: t.repos.fullName,
        defaultBranch: t.repos.defaultBranch,
      })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row ?? null;
  }

  async list(workspaceId: string, repoId: string): Promise<ConventionRecord[]> {
    const rows = await this.db
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)))
      .orderBy(STATUS_ORDER, sql`${t.conventions.confidence} desc nulls last`, asc(t.conventions.createdAt));
    return rows.map(rowToRecord);
  }

  async update(workspaceId: string, id: string, patch: ConventionPatch): Promise<ConventionRecord | null> {
    const [row] = await this.db
      .update(t.conventions)
      .set({
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.rule !== undefined ? { rule: patch.rule } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning();
    return row ? rowToRecord(row) : null;
  }

  async deletePending(workspaceId: string, repoId: string): Promise<number> {
    const rows = await this.db
      .delete(t.conventions)
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.status, 'pending'),
        ),
      )
      .returning({ id: t.conventions.id });
    return rows.length;
  }

  async insertMany(rows: NewConvention[]): Promise<ConventionRecord[]> {
    if (rows.length === 0) return [];
    const inserted = await this.db
      .insert(t.conventions)
      .values(rows.map((r) => ({ ...r, status: 'pending' as const })))
      .returning();
    return inserted.map(rowToRecord);
  }

  transaction<T>(fn: (repo: ConventionsRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzleConventionsRepository(tx)));
  }
}
