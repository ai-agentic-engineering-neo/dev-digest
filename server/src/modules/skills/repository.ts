import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

/**
 * Skills data-access: `skills` + `skill_versions`. Workspace-scoped throughout.
 * The agent side of `agent_skills` belongs to the agents repository.
 */

export type SkillRow = typeof t.skills.$inferSelect;
export type SkillVersionRow = typeof t.skillVersions.$inferSelect;

export type InsertSkill = Pick<
  typeof t.skills.$inferInsert,
  'workspaceId' | 'name' | 'description' | 'type' | 'source' | 'body' | 'enabled'
>;

export type UpdateSkill = Partial<
  Pick<InsertSkill, 'name' | 'description' | 'type' | 'body' | 'enabled'>
>;

export class SkillsRepository {
  constructor(private db: Db) {}

  async list(workspaceId: string): Promise<SkillRow[]> {
    return this.db
      .select()
      .from(t.skills)
      .where(eq(t.skills.workspaceId, workspaceId))
      .orderBy(asc(t.skills.createdAt), asc(t.skills.name));
  }

  async getById(workspaceId: string, id: string): Promise<SkillRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)));
    return row;
  }

  /** Insert a skill AND record version 1 in skill_versions. */
  async insert(values: InsertSkill): Promise<SkillRow> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(t.skills).values(values).returning();
      await tx
        .insert(t.skillVersions)
        .values({ skillId: row!.id, version: row!.version, body: row!.body });
      return row!;
    });
  }

  /** Update a skill; a body change bumps the version and snapshots the new body. */
  async update(
    workspaceId: string,
    id: string,
    patch: UpdateSkill,
  ): Promise<SkillRow | undefined> {
    const where = and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id));
    return this.db.transaction(async (tx) => {
      // Row lock: two concurrent body edits must not compute the same next version.
      const [existing] = await tx.select().from(t.skills).where(where).for('update');
      if (!existing) return undefined;
      if (Object.keys(patch).length === 0) return existing;

      const bodyChanged = patch.body !== undefined && patch.body !== existing.body;
      const [row] = await tx
        .update(t.skills)
        .set({ ...patch, ...(bodyChanged ? { version: existing.version + 1 } : {}) })
        .where(where)
        .returning();
      if (bodyChanged) {
        await tx
          .insert(t.skillVersions)
          .values({ skillId: id, version: row!.version, body: row!.body });
      }
      return row;
    });
  }

  /** Body snapshots of a skill, newest version first. Callers check the workspace first. */
  async listVersions(skillId: string): Promise<SkillVersionRow[]> {
    return this.db
      .select()
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(desc(t.skillVersions.version));
  }

  /** Versions and agent links cascade. Returns false if not in this workspace. */
  async deleteById(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }
}
