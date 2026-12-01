import { and, asc, count, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { AgentSkillsReader, PromptSkill } from '../application/ports.js';

/** The join on both workspace ids ignores any link that crosses workspaces. */
export class DrizzleAgentSkillsReader implements AgentSkillsReader {
  constructor(private readonly db: Db) {}

  async countByAgent(workspaceId: string, agentIds: string[]): Promise<Map<string, number>> {
    if (agentIds.length === 0) return new Map();
    const rows = await this.db
      .select({ agentId: t.agentSkills.agentId, skills: count() })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.skills.id, t.agentSkills.skillId))
      .where(
        and(eq(t.skills.workspaceId, workspaceId), inArray(t.agentSkills.agentId, agentIds)),
      )
      .groupBy(t.agentSkills.agentId);
    return new Map(rows.map((r) => [r.agentId, r.skills]));
  }

  linkedSkills(
    workspaceId: string,
    agentId: string,
  ): Promise<(PromptSkill & { enabled: boolean })[]> {
    return this.db
      .select({
        id: t.skills.id,
        version: t.skills.version,
        name: t.skills.name,
        type: t.skills.type,
        description: t.skills.description,
        body: t.skills.body,
        enabled: t.skills.enabled,
      })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agents.id, t.agentSkills.agentId))
      .innerJoin(
        t.skills,
        and(eq(t.skills.id, t.agentSkills.skillId), eq(t.skills.workspaceId, t.agents.workspaceId)),
      )
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agentSkills.agentId, agentId)))
      .orderBy(asc(t.agentSkills.order), asc(t.skills.name));
  }
}
