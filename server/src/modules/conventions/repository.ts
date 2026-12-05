import { and, desc, eq, max } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

/**
 * Conventions data-access. Owns the `conventions` table. Workspace-scoped on
 * every query so a rogue :conventionId can never reach across tenants.
 */

export type ConventionRow = typeof t.conventions.$inferSelect;

export interface InsertConvention {
  workspaceId: string;
  repoId: string;
  rule: string;
  evidencePath: string;
  evidenceSnippet: string;
  startLine: number;
  endLine: number;
  confidence: number;
}

export interface UpdateConventionPatch {
  rule?: string;
  accepted?: boolean;
}

/** Repo basics needed by the service — owner / name / defaultBranch / fullName / clonePath. */
export interface ConventionsRepoBasics {
  id: string;
  workspaceId: string;
  owner: string;
  name: string;
  fullName: string;
  defaultBranch: string;
  clonePath: string | null;
}

export class ConventionsRepository {
  constructor(private db: Db) {}

  async listForRepo(workspaceId: string, repoId: string): Promise<ConventionRow[]> {
    return this.db
      .select()
      .from(t.conventions)
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
        ),
      )
      .orderBy(desc(t.conventions.createdAt));
  }

  async acceptedForRepo(workspaceId: string, repoId: string): Promise<ConventionRow[]> {
    return this.db
      .select()
      .from(t.conventions)
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.accepted, true),
        ),
      )
      .orderBy(desc(t.conventions.createdAt));
  }

  async getById(
    workspaceId: string,
    repoId: string,
    id: string,
  ): Promise<ConventionRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.conventions)
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.id, id),
        ),
      );
    return row;
  }

  /** The max(created_at) across this repo's rows — drives "last scan" subtitle. */
  async latestCreatedAt(workspaceId: string, repoId: string): Promise<Date | null> {
    const [row] = await this.db
      .select({ ts: max(t.conventions.createdAt) })
      .from(t.conventions)
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
        ),
      );
    return row?.ts ?? null;
  }

  async deletePending(workspaceId: string, repoId: string): Promise<number> {
    const rows = await this.db
      .delete(t.conventions)
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.accepted, false),
        ),
      )
      .returning({ id: t.conventions.id });
    return rows.length;
  }

  async insertMany(rows: InsertConvention[]): Promise<ConventionRow[]> {
    if (rows.length === 0) return [];
    return this.db
      .insert(t.conventions)
      .values(
        rows.map((r) => ({
          workspaceId: r.workspaceId,
          repoId: r.repoId,
          rule: r.rule,
          evidencePath: r.evidencePath,
          evidenceSnippet: r.evidenceSnippet,
          startLine: r.startLine,
          endLine: r.endLine,
          confidence: r.confidence,
          accepted: false,
        })),
      )
      .returning();
  }

  async updateOne(
    workspaceId: string,
    repoId: string,
    id: string,
    patch: UpdateConventionPatch,
  ): Promise<ConventionRow | undefined> {
    const [row] = await this.db
      .update(t.conventions)
      .set({
        ...(patch.rule !== undefined ? { rule: patch.rule } : {}),
        ...(patch.accepted !== undefined ? { accepted: patch.accepted } : {}),
      })
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.id, id),
        ),
      )
      .returning();
    return row;
  }

  async deleteOne(workspaceId: string, repoId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.conventions)
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.id, id),
        ),
      )
      .returning({ id: t.conventions.id });
    return rows.length > 0;
  }

  /** Flip pending→accepted for every pending row of the repo. */
  async acceptAllPending(workspaceId: string, repoId: string): Promise<number> {
    const rows = await this.db
      .update(t.conventions)
      .set({ accepted: true })
      .where(
        and(
          eq(t.conventions.workspaceId, workspaceId),
          eq(t.conventions.repoId, repoId),
          eq(t.conventions.accepted, false),
        ),
      )
      .returning({ id: t.conventions.id });
    return rows.length;
  }

  async deleteAllPending(workspaceId: string, repoId: string): Promise<number> {
    return this.deletePending(workspaceId, repoId);
  }

  async repoBasics(
    workspaceId: string,
    repoId: string,
  ): Promise<ConventionsRepoBasics | null> {
    const [row] = await this.db
      .select({
        id: t.repos.id,
        workspaceId: t.repos.workspaceId,
        owner: t.repos.owner,
        name: t.repos.name,
        fullName: t.repos.fullName,
        defaultBranch: t.repos.defaultBranch,
        clonePath: t.repos.clonePath,
      })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row ?? null;
  }
}

