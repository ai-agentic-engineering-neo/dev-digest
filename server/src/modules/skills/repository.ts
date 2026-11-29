import { and, count, desc, eq, sql } from 'drizzle-orm';
import type { Skill, SkillSource, SkillType, SkillVersion } from '@devdigest/shared';
import type { DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { NewSkill, SkillPatch, SkillRepository } from './ports.js';

type SkillRow = typeof t.skills.$inferSelect;

function rowToSkill(row: SkillRow, agentCount?: number): Skill {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type as SkillType,
    source: row.source as SkillSource,
    body: row.body,
    enabled: row.enabled,
    version: row.version,
    evidence_files: row.evidenceFiles ?? null,
    ...(agentCount !== undefined ? { agent_count: agentCount } : {}),
  };
}

/** Infrastructure ring: the only code that knows the `skills` / `skill_versions` tables. */
export class DrizzleSkillRepository implements SkillRepository {
  constructor(private readonly db: DbOrTx) {}

  /** Links per skill, scoped to the workspace (optionally to one skill). */
  private agentCounts(workspaceId: string, skillId?: string) {
    return this.db
      .select({ skillId: t.agentSkills.skillId, n: count() })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(
        skillId
          ? and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, skillId))
          : eq(t.skills.workspaceId, workspaceId),
      )
      .groupBy(t.agentSkills.skillId);
  }

  async list(workspaceId: string): Promise<Skill[]> {
    const [rows, counts] = await Promise.all([
      this.db
        .select()
        .from(t.skills)
        .where(eq(t.skills.workspaceId, workspaceId))
        .orderBy(desc(t.skills.createdAt)),
      this.agentCounts(workspaceId),
    ]);
    const byId = new Map(counts.map((c) => [c.skillId, c.n]));
    return rows.map((r) => rowToSkill(r, byId.get(r.id) ?? 0));
  }

  async getById(workspaceId: string, id: string): Promise<Skill | null> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)));
    if (!row) return null;
    const [c] = await this.agentCounts(workspaceId, id);
    return rowToSkill(row, c?.n ?? 0);
  }

  async findByName(workspaceId: string, name: string): Promise<Skill | null> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), sql`lower(${t.skills.name}) = lower(${name})`));
    return row ? rowToSkill(row) : null;
  }

  async insert(values: NewSkill, version: number): Promise<Skill> {
    const [row] = await this.db
      .insert(t.skills)
      .values({ ...values, version })
      .returning();
    await this.db.insert(t.skillVersions).values({ skillId: row!.id, version, body: row!.body });
    return rowToSkill(row!, 0);
  }

  async update(workspaceId: string, id: string, patch: SkillPatch): Promise<Skill | null> {
    const [row] = await this.db
      .update(t.skills)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.type !== undefined ? { type: patch.type } : {}),
        ...(patch.body !== undefined ? { body: patch.body } : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.version !== undefined ? { version: patch.version } : {}),
      })
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning();
    if (!row) return null;
    if (patch.version !== undefined) {
      await this.db
        .insert(t.skillVersions)
        .values({ skillId: row.id, version: patch.version, body: row.body })
        .onConflictDoNothing();
    }
    const [c] = await this.agentCounts(workspaceId, id);
    return rowToSkill(row, c?.n ?? 0);
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  async listVersions(skillId: string): Promise<SkillVersion[]> {
    const rows = await this.db
      .select()
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(desc(t.skillVersions.version));
    return rows.map((r) => ({
      skill_id: r.skillId,
      version: r.version,
      body: r.body,
      created_at: r.createdAt.toISOString(),
    }));
  }

  transaction<T>(fn: (repo: SkillRepository) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new DrizzleSkillRepository(tx)));
  }
}
