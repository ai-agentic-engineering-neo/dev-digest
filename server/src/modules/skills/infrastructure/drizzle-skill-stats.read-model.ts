import { and, asc, count, eq, gte } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { PullCount, SkillStatsReadModel } from '../application/ports.js';
import type { FindingTally } from '../domain/stats.js';

/**
 * Read side for skill statistics: joins tables owned by agents and reviews
 * (read-side exception). Only `done` runs count.
 */
export class DrizzleSkillStatsReadModel implements SkillStatsReadModel {
  constructor(private readonly db: Db) {}

  usedBy(workspaceId: string, skillId: string): Promise<{ id: string; name: string }[]> {
    return this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agents.id, t.agentSkills.agentId))
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agentSkills.skillId, skillId)))
      .orderBy(asc(t.agents.name));
  }

  usedByCounts(workspaceId: string): Promise<{ skillId: string; agents: number }[]> {
    return this.db
      .select({ skillId: t.agentSkills.skillId, agents: count() })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agents.id, t.agentSkills.agentId))
      .where(eq(t.agents.workspaceId, workspaceId))
      .groupBy(t.agentSkills.skillId);
  }

  pullCounts(workspaceId: string, since: Date, skillId?: string): Promise<PullCount[]> {
    // One row per (linked skill, done run of that agent); `pulled` counts the
    // rows that have a matching snapshot (count() skips the NULLs of the left join).
    return this.db
      .select({
        skillId: t.agentSkills.skillId,
        runs: count(t.agentRuns.id),
        pulled: count(t.agentRunSkills.runId),
      })
      .from(t.agentSkills)
      .innerJoin(t.agentRuns, eq(t.agentRuns.agentId, t.agentSkills.agentId))
      .leftJoin(
        t.agentRunSkills,
        and(
          eq(t.agentRunSkills.runId, t.agentRuns.id),
          eq(t.agentRunSkills.skillId, t.agentSkills.skillId),
        ),
      )
      .where(
        and(
          this.doneSince(workspaceId, since),
          skillId ? eq(t.agentSkills.skillId, skillId) : undefined,
        ),
      )
      .groupBy(t.agentSkills.skillId);
  }

  findingTallies(workspaceId: string, since: Date, skillId?: string): Promise<FindingTally[]> {
    return this.db
      .select({
        skillId: t.agentRunSkills.skillId,
        category: t.findings.category,
        total: count(),
        accepted: count(t.findings.acceptedAt),
        dismissed: count(t.findings.dismissedAt),
      })
      .from(t.agentRunSkills)
      .innerJoin(t.agentRuns, eq(t.agentRuns.id, t.agentRunSkills.runId))
      .innerJoin(
        t.reviews,
        and(eq(t.reviews.runId, t.agentRuns.id), eq(t.reviews.kind, 'review')),
      )
      .innerJoin(t.findings, eq(t.findings.reviewId, t.reviews.id))
      .where(
        and(
          this.doneSince(workspaceId, since),
          skillId ? eq(t.agentRunSkills.skillId, skillId) : undefined,
        ),
      )
      .groupBy(t.agentRunSkills.skillId, t.findings.category);
  }

  private doneSince(workspaceId: string, since: Date) {
    return and(
      eq(t.agentRuns.workspaceId, workspaceId),
      eq(t.agentRuns.status, 'done'),
      gte(t.agentRuns.ranAt, since),
    );
  }
}
