import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { NewSkill, SkillRepository } from '../application/ports.js';
import { skillNameTaken } from '../domain/errors.js';
import type { NewSkillVersion, Skill, SkillChanges, SkillVersion } from '../domain/skill.js';
import { toSkill, toSkillVersion } from './skill.mapper.js';
import { isUniqueViolation } from './unique-violation.js';

/** Accepts the root db or a transaction handle (same query API). */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

export class DrizzleSkillRepository implements SkillRepository {
  constructor(private readonly db: DbOrTx) {}

  async lockForWrite(workspaceId: string): Promise<void> {
    await this.db.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`skills:${workspaceId}`}))`,
    );
  }

  async list(workspaceId: string): Promise<Skill[]> {
    const rows = await this.db
      .select()
      .from(t.skills)
      .where(eq(t.skills.workspaceId, workspaceId))
      .orderBy(asc(t.skills.createdAt), asc(t.skills.name));
    return rows.map(toSkill);
  }

  async findById(workspaceId: string, id: string): Promise<Skill | null> {
    const [row] = await this.db.select().from(t.skills).where(this.owned(workspaceId, id));
    return row ? toSkill(row) : null;
  }

  async findByName(workspaceId: string, name: string): Promise<Skill | null> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.name, name)))
      .limit(1);
    return row ? toSkill(row) : null;
  }

  async existingIds(workspaceId: string, ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select({ id: t.skills.id })
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), inArray(t.skills.id, ids)));
    return rows.map((r) => r.id);
  }

  async insert(workspaceId: string, skill: NewSkill): Promise<Skill> {
    const [row] = await this.db
      .insert(t.skills)
      .values({ workspaceId, ...skill })
      .returning()
      .catch(rethrowNameClash(skill.name));
    return toSkill(row!);
  }

  async update(
    workspaceId: string,
    id: string,
    changes: SkillChanges & { version?: number },
  ): Promise<Skill | null> {
    const [row] = await this.db
      .update(t.skills)
      .set(changes)
      .where(this.owned(workspaceId, id))
      .returning()
      .catch(rethrowNameClash(changes.name));
    return row ? toSkill(row) : null;
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(this.owned(workspaceId, id))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  async addVersion(workspaceId: string, skillId: string, version: NewSkillVersion): Promise<void> {
    if (!(await this.findById(workspaceId, skillId))) return;
    await this.db.insert(t.skillVersions).values({ skillId, ...version });
  }

  async listVersions(workspaceId: string, skillId: string): Promise<SkillVersion[]> {
    const rows = await this.db
      .select({ version: t.skillVersions })
      .from(t.skillVersions)
      .innerJoin(t.skills, eq(t.skills.id, t.skillVersions.skillId))
      .where(this.owned(workspaceId, skillId))
      .orderBy(desc(t.skillVersions.version));
    return rows.map((r) => toSkillVersion(r.version));
  }

  async findVersion(
    workspaceId: string,
    skillId: string,
    version: number,
  ): Promise<SkillVersion | null> {
    const [row] = await this.db
      .select({ version: t.skillVersions })
      .from(t.skillVersions)
      .innerJoin(t.skills, eq(t.skills.id, t.skillVersions.skillId))
      .where(and(this.owned(workspaceId, skillId), eq(t.skillVersions.version, version)));
    return row ? toSkillVersion(row.version) : null;
  }

  private owned(workspaceId: string, id: string) {
    return and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id));
  }
}

/**
 * `lockForWrite` + `findByName` already reject a taken name; the unique index
 * catches a writer that skips the lock (the seed, for example).
 */
function rethrowNameClash(name: string | undefined) {
  return (err: unknown): never => {
    if (name !== undefined && isUniqueViolation(err, 'skills_ws_name_uq')) throw skillNameTaken(name);
    throw err;
  };
}
