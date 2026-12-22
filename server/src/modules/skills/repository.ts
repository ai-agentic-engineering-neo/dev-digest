import { and, asc, count, eq } from 'drizzle-orm';
import type { Skill, SkillSource, SkillSummary, SkillType } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { INITIAL_SKILL_VERSION } from './constants.js';
import { isBodyChange } from './helpers.js';
import type { SkillStore } from './ports.js';
import type { NewSkill, SkillPatch } from './types.js';

type SkillRow = typeof t.skills.$inferSelect;

/** Skills data access: `skills`, `skill_versions`, and link counts from `agent_skills`. */
export class SkillsRepository implements SkillStore {
  constructor(private db: Db) {}

  async listSkillSummaries(workspaceId: string): Promise<SkillSummary[]> {
    const rows = await this.db
      .select({ skill: t.skills, agentCount: count(t.agentSkills.agentId) })
      .from(t.skills)
      .leftJoin(t.agentSkills, eq(t.agentSkills.skillId, t.skills.id))
      .where(eq(t.skills.workspaceId, workspaceId))
      .groupBy(t.skills.id)
      .orderBy(asc(t.skills.name), asc(t.skills.createdAt));

    return rows.map((row) => {
      return { ...mapSkillRow(row.skill), agents_count: row.agentCount };
    });
  }

  async getSkill(workspaceId: string, skillId: string): Promise<Skill | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, skillId)));

    return row ? mapSkillRow(row) : undefined;
  }

  async insertSkill(values: NewSkill): Promise<Skill> {
    const [row] = await this.db
      .insert(t.skills)
      .values({
        workspaceId: values.workspaceId,
        name: values.name,
        description: values.description,
        type: values.type,
        source: values.source,
        body: values.body,
        enabled: values.enabled,
        version: INITIAL_SKILL_VERSION,
      })
      .returning();

    return mapSkillRow(row!);
  }

  async updateSkill(
    workspaceId: string,
    skillId: string,
    patch: SkillPatch,
  ): Promise<Skill | undefined> {
    return this.db.transaction(async (transaction) => {
      // Lock the row so two edits can't both save the same old version.
      const [existing] = await transaction
        .select()
        .from(t.skills)
        .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, skillId)))
        .for('update');

      if (!existing) {
        return undefined;
      }

      const shouldBumpVersion = isBodyChange(existing.body, patch);

      if (shouldBumpVersion) {
        await transaction
          .insert(t.skillVersions)
          .values({ skillId, version: existing.version, body: existing.body })
          .onConflictDoNothing();
      }

      const changes = {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.type !== undefined ? { type: patch.type } : {}),
        ...(patch.body !== undefined ? { body: patch.body } : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(shouldBumpVersion ? { version: existing.version + 1 } : {}),
      };

      if (Object.keys(changes).length === 0) {
        return mapSkillRow(existing);
      }

      const [row] = await transaction
        .update(t.skills)
        .set(changes)
        .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, skillId)))
        .returning();

      return row ? mapSkillRow(row) : undefined;
    });
  }

  async deleteSkill(workspaceId: string, skillId: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, skillId)))
      .returning({ id: t.skills.id });

    return rows.length > 0;
  }
}

function mapSkillRow(row: SkillRow): Skill {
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
  };
}
