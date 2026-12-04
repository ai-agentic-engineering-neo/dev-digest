import { and, asc, count, desc, eq, type SQL } from 'drizzle-orm';
import type {
  Skill,
  SkillSource,
  SkillType,
  SkillVersion,
  SkillVersionSummary,
} from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { INITIAL_SKILL_VERSION } from './constants.js';
import type { AgentSkillBlock, NewSkill, SkillPatch, SkillStore } from './ports.js';

type SkillRow = typeof t.skills.$inferSelect;

function toSkillDto(row: SkillRow, agentCount: number): Skill {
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
    agent_count: agentCount,
    created_at: row.createdAt.toISOString(),
  };
}

/** Drizzle implementation of the skills `SkillStore` port. Workspace-scoped. */
export class SkillRepository implements SkillStore {
  constructor(private db: Db) {}

  /** Skills + how many agents link each (left join + count, never stored). */
  private async select(where: SQL | undefined): Promise<Skill[]> {
    const rows = await this.db
      .select({ skill: t.skills, agentCount: count(t.agentSkills.agentId) })
      .from(t.skills)
      .leftJoin(t.agentSkills, eq(t.agentSkills.skillId, t.skills.id))
      .where(where)
      .groupBy(t.skills.id)
      .orderBy(desc(t.skills.createdAt), asc(t.skills.name));
    return rows.map((r) => toSkillDto(r.skill, Number(r.agentCount)));
  }

  list(workspaceId: string): Promise<Skill[]> {
    return this.select(eq(t.skills.workspaceId, workspaceId));
  }

  async getById(workspaceId: string, id: string): Promise<Skill | undefined> {
    const [skill] = await this.select(
      and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)),
    );
    return skill;
  }

  async findByName(workspaceId: string, name: string): Promise<Skill | undefined> {
    const [skill] = await this.select(
      and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.name, name)),
    );
    return skill;
  }

  async insert(values: NewSkill): Promise<Skill> {
    const row = await this.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(t.skills)
        .values({ ...values, version: INITIAL_SKILL_VERSION })
        .returning();
      await tx
        .insert(t.skillVersions)
        .values({ skillId: inserted!.id, version: INITIAL_SKILL_VERSION, body: inserted!.body });
      return inserted!;
    });
    return toSkillDto(row, 0);
  }

  async update(workspaceId: string, id: string, patch: SkillPatch): Promise<Skill | undefined> {
    const row = await this.db.transaction(async (tx) => {
      const [updated] = await tx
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
      if (updated && patch.version !== undefined) {
        await tx
          .insert(t.skillVersions)
          .values({ skillId: updated.id, version: patch.version, body: updated.body })
          .onConflictDoNothing();
      }
      return updated;
    });
    if (!row) return undefined;
    return this.getById(workspaceId, row.id);
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  async listVersions(skillId: string): Promise<SkillVersionSummary[]> {
    const rows = await this.db
      .select({ version: t.skillVersions.version, createdAt: t.skillVersions.createdAt })
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(desc(t.skillVersions.version));
    return rows.map((r) => ({
      skill_id: skillId,
      version: r.version,
      created_at: r.createdAt.toISOString(),
    }));
  }

  async getVersion(skillId: string, version: number): Promise<SkillVersion | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skillVersions)
      .where(and(eq(t.skillVersions.skillId, skillId), eq(t.skillVersions.version, version)));
    return row
      ? {
          skill_id: row.skillId,
          version: row.version,
          body: row.body,
          created_at: row.createdAt.toISOString(),
        }
      : undefined;
  }

  /** Skills that reach the agent's prompt: link.enabled AND skill.enabled, by link order. */
  async enabledBlocksForAgent(agentId: string): Promise<AgentSkillBlock[]> {
    return this.db
      .select({
        id: t.skills.id,
        name: t.skills.name,
        description: t.skills.description,
        body: t.skills.body,
        version: t.skills.version,
      })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(
        and(
          eq(t.agentSkills.agentId, agentId),
          eq(t.agentSkills.enabled, true),
          eq(t.skills.enabled, true),
        ),
      )
      .orderBy(asc(t.agentSkills.order), asc(t.skills.name));
  }
}
