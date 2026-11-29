import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { SkillUsed, type AgentRunSummary } from '@devdigest/shared';
import type { DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { CategoryCount, RunRow, SeverityDayCount, TracedRun } from './domain.js';
import type { AgentStatsRepository } from './ports.js';

/** UTC calendar day of a run, as YYYY-MM-DD. */
const RUN_DAY = sql<string>`to_char(${t.agentRuns.ranAt} at time zone 'UTC', 'YYYY-MM-DD')`;
/** Post-M3 traces always carry `prompt_assembly.skills` (null when no skill was injected). */
const HAS_SKILLS_SLOT = sql`(${t.runTraces.trace} -> 'prompt_assembly') ? 'skills'`;
/** `skills_used` is written only when at least one skill was injected; absent means none. */
const SKILLS_USED = sql<unknown>`coalesce(${t.runTraces.trace} -> 'prompt_assembly' -> 'skills_used', '[]'::jsonb)`;

const SkillsUsedList = z.array(SkillUsed.pick({ id: true, name: true }));

/** Infrastructure ring: read-only aggregates over runs, findings and traces of one agent. */
export class DrizzleAgentStatsRepository implements AgentStatsRepository {
  constructor(private readonly db: DbOrTx) {}

  /** The agent's runs in the workspace since `since`; findings join to them via `reviews.run_id`. */
  private runScope(workspaceId: string, agentId: string, since: Date) {
    return and(
      eq(t.agentRuns.workspaceId, workspaceId),
      eq(t.agentRuns.agentId, agentId),
      gte(t.agentRuns.ranAt, since),
    );
  }

  async findAgent(workspaceId: string, agentId: string) {
    const [row] = await this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)));
    return row ?? null;
  }

  async runsSince(workspaceId: string, agentId: string, since: Date): Promise<RunRow[]> {
    return this.db
      .select({
        ranAt: t.agentRuns.ranAt,
        status: t.agentRuns.status,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
      })
      .from(t.agentRuns)
      .where(this.runScope(workspaceId, agentId, since));
  }

  async findingOutcomes(workspaceId: string, agentId: string, since: Date) {
    const [row] = await this.db
      .select({
        accepted: sql<number>`count(${t.findings.acceptedAt})::int`,
        dismissed: sql<number>`count(${t.findings.dismissedAt})::int`,
      })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id))
      .innerJoin(t.agentRuns, eq(t.reviews.runId, t.agentRuns.id))
      .where(this.runScope(workspaceId, agentId, since));
    return { accepted: row?.accepted ?? 0, dismissed: row?.dismissed ?? 0 };
  }

  async findingsByCategory(workspaceId: string, agentId: string, since: Date): Promise<CategoryCount[]> {
    return this.db
      .select({ category: t.findings.category, count: count() })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id))
      .innerJoin(t.agentRuns, eq(t.reviews.runId, t.agentRuns.id))
      .where(this.runScope(workspaceId, agentId, since))
      .groupBy(t.findings.category);
  }

  async findingsBySeverityDay(workspaceId: string, agentId: string, since: Date): Promise<SeverityDayCount[]> {
    return this.db
      .select({ day: RUN_DAY, severity: t.findings.severity, count: count() })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id))
      .innerJoin(t.agentRuns, eq(t.reviews.runId, t.agentRuns.id))
      .where(this.runScope(workspaceId, agentId, since))
      .groupBy(RUN_DAY, t.findings.severity);
  }

  async tracedSkillsSince(workspaceId: string, agentId: string, since: Date): Promise<TracedRun[]> {
    const rows = await this.db
      .select({ ranAt: t.agentRuns.ranAt, skills: SKILLS_USED })
      .from(t.agentRuns)
      .innerJoin(t.runTraces, eq(t.runTraces.runId, t.agentRuns.id))
      .where(and(this.runScope(workspaceId, agentId, since), HAS_SKILLS_SLOT));
    // Trace JSON is parsed at this boundary; a malformed list counts as "no skills".
    return rows.map((r) => {
      const parsed = SkillsUsedList.safeParse(r.skills);
      return { ranAt: r.ranAt, skills: parsed.success ? parsed.data : [] };
    });
  }

  async recentRuns(workspaceId: string, agentId: string, limit: number): Promise<AgentRunSummary[]> {
    const rows = await this.db
      .select({
        id: t.agentRuns.id,
        ranAt: t.agentRuns.ranAt,
        status: t.agentRuns.status,
        source: t.agentRuns.source,
        tokensIn: t.agentRuns.tokensIn,
        tokensOut: t.agentRuns.tokensOut,
        costUsd: t.agentRuns.costUsd,
        findings: t.agentRuns.findingsCount,
        prNumber: t.pullRequests.number,
        repoId: t.pullRequests.repoId,
      })
      .from(t.agentRuns)
      .leftJoin(t.pullRequests, eq(t.agentRuns.prId, t.pullRequests.id))
      .where(and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.agentId, agentId)))
      .orderBy(desc(t.agentRuns.ranAt))
      .limit(limit);
    return rows.map((r) => ({
      run_id: r.id,
      ran_at: r.ranAt.toISOString(),
      status: r.status,
      source: r.source,
      pr_number: r.prNumber,
      repo_id: r.repoId,
      tokens: r.tokensIn === null && r.tokensOut === null ? null : (r.tokensIn ?? 0) + (r.tokensOut ?? 0),
      cost_usd: r.costUsd,
      findings: r.findings,
    }));
  }
}
