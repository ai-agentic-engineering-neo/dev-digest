import { and, asc, count, desc, eq, max, sql } from 'drizzle-orm';
import type { SkillSource, SkillType } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { executor } from '../../db/tx.js';
import type { TxHandle } from '../../platform/unit-of-work.js';
import type { SkillsStore } from './ports.js';
import type {
  NewSkill,
  SkillAgentUseRecord,
  SkillChanges,
  SkillRecord,
  SkillRunUsage,
  SkillVersionRecord,
} from './types.js';

type SkillRow = typeof t.skills.$inferSelect;

/** Row → domain record. The row type stops here (OA-R2). */
function toSkillRecord(row: SkillRow): SkillRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description,
    type: row.type as SkillType,
    source: row.source as SkillSource,
    body: row.body,
    enabled: row.enabled,
    version: row.version,
    evidenceFiles: row.evidenceFiles ?? null,
    createdAt: row.createdAt,
  };
}

/**
 * skills — data access over `skills` + `skill_versions` (owned by this module).
 * Workspace-scoped wherever a caller addresses a skill by id. The
 * `agent_skills` link table is owned by the agents module.
 */
export class SkillsRepository implements SkillsStore {
  constructor(private readonly db: Db) {}

  async list(workspaceId: string): Promise<SkillRecord[]> {
    const rows = await this.db
      .select()
      .from(t.skills)
      .where(eq(t.skills.workspaceId, workspaceId))
      .orderBy(asc(t.skills.name));
    return rows.map(toSkillRecord);
  }

  async findById(workspaceId: string, id: string, tx?: TxHandle): Promise<SkillRecord | undefined> {
    const [row] = await executor(this.db, tx)
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)));
    return row ? toSkillRecord(row) : undefined;
  }

  async insert(skill: NewSkill, tx?: TxHandle): Promise<SkillRecord> {
    const [row] = await executor(this.db, tx).insert(t.skills).values(skill).returning();
    return toSkillRecord(row!);
  }

  async update(
    workspaceId: string,
    id: string,
    changes: SkillChanges,
    tx?: TxHandle,
  ): Promise<SkillRecord | undefined> {
    const [row] = await executor(this.db, tx)
      .update(t.skills)
      .set(changes)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning();
    return row ? toSkillRecord(row) : undefined;
  }

  async deleteById(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  async snapshotVersion(skillId: string, version: number, body: string, tx?: TxHandle): Promise<void> {
    await executor(this.db, tx)
      .insert(t.skillVersions)
      .values({ skillId, version, body })
      .onConflictDoNothing({ target: [t.skillVersions.skillId, t.skillVersions.version] });
  }

  async listVersions(skillId: string): Promise<SkillVersionRecord[]> {
    const rows = await this.db
      .select()
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(desc(t.skillVersions.version));
    return rows.map((r) => ({ skillId: r.skillId, version: r.version, body: r.body, createdAt: r.createdAt }));
  }

  async agentUses(skillId: string): Promise<SkillAgentUseRecord[]> {
    const rows = await this.db
      .select({
        agentId: t.agents.id,
        agentName: t.agents.name,
        agentEnabled: t.agents.enabled,
        order: t.agentSkills.order,
      })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agentSkills.agentId, t.agents.id))
      .where(eq(t.agentSkills.skillId, skillId))
      .orderBy(asc(t.agents.name));
    return rows;
  }

  async runUsage(
    workspaceId: string,
    skill: Pick<SkillRecord, 'id' | 'name'>,
    limit: number,
  ): Promise<SkillRunUsage> {
    const pa = sql`(${t.runTraces.trace} -> 'prompt_assembly')`;
    // Match by id; traces written before skill_ids existed fall back to the name.
    const includesSkill = sql`(
      (${pa} -> 'skill_ids') ? ${skill.id}
      OR ((${pa} -> 'skill_ids') IS NULL AND (${pa} -> 'skill_names') ? ${skill.name})
    )`;
    const where = and(eq(t.agentRuns.workspaceId, workspaceId), includesSkill);

    const [agg] = await this.db
      .select({ total: count(), lastUsedAt: max(t.agentRuns.ranAt) })
      .from(t.runTraces)
      .innerJoin(t.agentRuns, eq(t.runTraces.runId, t.agentRuns.id))
      .where(where);

    const recent = await this.db
      .select({
        runId: t.agentRuns.id,
        ranAt: t.agentRuns.ranAt,
        agentName: t.agents.name,
        prId: t.agentRuns.prId,
        prNumber: t.pullRequests.number,
        repoId: t.pullRequests.repoId,
        status: t.agentRuns.status,
        findings: t.agentRuns.findingsCount,
        skillsTokens: sql<number | null>`(${pa} ->> 'skills_tokens')::int`,
      })
      .from(t.runTraces)
      .innerJoin(t.agentRuns, eq(t.runTraces.runId, t.agentRuns.id))
      .leftJoin(t.agents, eq(t.agentRuns.agentId, t.agents.id))
      .leftJoin(t.pullRequests, eq(t.agentRuns.prId, t.pullRequests.id))
      .where(where)
      .orderBy(desc(t.agentRuns.ranAt))
      .limit(limit);

    return {
      total: Number(agg?.total ?? 0),
      lastUsedAt: agg?.lastUsedAt ? new Date(agg.lastUsedAt) : null,
      recent,
    };
  }
}
