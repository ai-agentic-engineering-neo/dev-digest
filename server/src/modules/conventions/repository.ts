import { and, asc, desc, eq } from 'drizzle-orm';
import type { ConventionCandidate, ConventionDraft } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ConventionPatch, ConventionRepo, ConventionStore } from './ports.js';

type ConventionRow = typeof t.conventions.$inferSelect;

function toDto(row: ConventionRow): ConventionCandidate {
  return {
    id: row.id,
    rule: row.rule,
    evidence_path: row.evidencePath ?? '',
    evidence_snippet: row.evidenceSnippet ?? '',
    confidence: row.confidence ?? 0,
    accepted: row.accepted,
  };
}

/** Drizzle implementation of the `ConventionStore` port. Workspace-scoped. */
export class ConventionsRepository implements ConventionStore {
  constructor(private db: Db) {}

  async findRepo(workspaceId: string, repoId: string): Promise<ConventionRepo | undefined> {
    const [row] = await this.db
      .select({
        id: t.repos.id,
        owner: t.repos.owner,
        name: t.repos.name,
        clonePath: t.repos.clonePath,
      })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row;
  }

  async listByRepo(workspaceId: string, repoId: string): Promise<ConventionCandidate[]> {
    const rows = await this.db
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)))
      .orderBy(desc(t.conventions.confidence), asc(t.conventions.rule));
    return rows.map(toDto);
  }

  async replaceForRepo(
    workspaceId: string,
    repoId: string,
    drafts: ConventionDraft[],
  ): Promise<ConventionCandidate[]> {
    const rows = await this.db.transaction(async (tx) => {
      await tx
        .delete(t.conventions)
        .where(
          and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)),
        );
      if (drafts.length === 0) return [];
      return tx
        .insert(t.conventions)
        .values(
          drafts.map((d) => ({
            workspaceId,
            repoId,
            rule: d.rule,
            evidencePath: d.evidence_path,
            evidenceSnippet: d.evidence_snippet,
            confidence: d.confidence,
            accepted: false,
          })),
        )
        .returning();
    });
    return rows
      .map(toDto)
      .sort((a, b) => b.confidence - a.confidence || a.rule.localeCompare(b.rule));
  }

  async update(
    workspaceId: string,
    id: string,
    patch: ConventionPatch,
  ): Promise<ConventionCandidate | undefined> {
    const [row] = await this.db
      .update(t.conventions)
      .set(patch)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning();
    return row ? toDto(row) : undefined;
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning({ id: t.conventions.id });
    return rows.length > 0;
  }

  async setAcceptedForRepo(
    workspaceId: string,
    repoId: string,
    accepted: boolean,
  ): Promise<void> {
    await this.db
      .update(t.conventions)
      .set({ accepted })
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)));
  }
}
