import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type {
  AgentRunRow,
  FindingRow,
  MultiAgentRunAgentRow,
  MultiAgentRunRow,
  ReviewRow,
} from '../../../db/rows.js';

// ---- multi-agent runs + their agent-run links -----------------------------

export async function insertMultiAgentRun(
  db: Db,
  values: { workspaceId: string; prId: string; diffOnly: boolean },
): Promise<MultiAgentRunRow> {
  const [row] = await db.insert(t.multiAgentRuns).values(values).returning();
  return row!;
}

export async function insertLinks(
  db: Db,
  links: {
    multiAgentRunId: string;
    agentRunId: string;
    position: number;
    agentId: string | null;
    agentName: string;
  }[],
): Promise<void> {
  if (links.length === 0) return;
  await db.insert(t.multiAgentRunAgents).values(links);
}

/** One multi-agent run of the workspace with its PR number and title (null when the PR is gone). */
export async function getMultiAgentRun(
  db: Db,
  workspaceId: string,
  id: string,
): Promise<{ run: MultiAgentRunRow; prNumber: number | null; prTitle: string | null } | undefined> {
  const [row] = await db
    .select({ run: t.multiAgentRuns, prNumber: t.pullRequests.number, prTitle: t.pullRequests.title })
    .from(t.multiAgentRuns)
    .leftJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
    .where(and(eq(t.multiAgentRuns.workspaceId, workspaceId), eq(t.multiAgentRuns.id, id)))
    .limit(1);
  return row
    ? { run: row.run, prNumber: row.prNumber ?? null, prTitle: row.prTitle ?? null }
    : undefined;
}

/** Multi-agent runs of a PR, newest first, with the status of each linked agent run. */
export async function listMultiAgentRunsForPull(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<{ id: string; ranAt: Date; statuses: (string | null)[] }[]> {
  const rows = await db
    .select({ id: t.multiAgentRuns.id, ranAt: t.multiAgentRuns.ranAt, status: t.agentRuns.status })
    .from(t.multiAgentRuns)
    .innerJoin(t.multiAgentRunAgents, eq(t.multiAgentRunAgents.multiAgentRunId, t.multiAgentRuns.id))
    .leftJoin(t.agentRuns, eq(t.agentRuns.id, t.multiAgentRunAgents.agentRunId))
    .where(and(eq(t.multiAgentRuns.workspaceId, workspaceId), eq(t.multiAgentRuns.prId, prId)))
    .orderBy(desc(t.multiAgentRuns.ranAt), desc(t.multiAgentRuns.id));
  const out = new Map<string, { id: string; ranAt: Date; statuses: (string | null)[] }>();
  for (const r of rows) {
    const item = out.get(r.id) ?? { id: r.id, ranAt: r.ranAt, statuses: [] };
    item.statuses.push(r.status ?? null);
    out.set(r.id, item);
  }
  return [...out.values()];
}

/** Links joined with their agent runs, in selection order. */
export async function columnsForGroup(
  db: Db,
  multiAgentRunId: string,
): Promise<{ link: MultiAgentRunAgentRow; run: AgentRunRow | null }[]> {
  const rows = await db
    .select({ link: t.multiAgentRunAgents, run: t.agentRuns })
    .from(t.multiAgentRunAgents)
    .leftJoin(t.agentRuns, eq(t.agentRuns.id, t.multiAgentRunAgents.agentRunId))
    .where(eq(t.multiAgentRunAgents.multiAgentRunId, multiAgentRunId))
    .orderBy(asc(t.multiAgentRunAgents.position));
  return rows.map((r) => ({ link: r.link, run: r.run ?? null }));
}

/** The review (kind 'review') each run produced, with findings — two queries for any number of runs. */
export async function reviewsForRuns(
  db: Db,
  runIds: string[],
): Promise<{ review: ReviewRow; findings: FindingRow[] }[]> {
  if (runIds.length === 0) return [];
  const reviews = await db
    .select()
    .from(t.reviews)
    .where(and(inArray(t.reviews.runId, runIds), eq(t.reviews.kind, 'review')))
    .orderBy(desc(t.reviews.createdAt));
  if (reviews.length === 0) return [];
  const findings = await db
    .select()
    .from(t.findings)
    .where(inArray(t.findings.reviewId, reviews.map((r) => r.id)));
  return reviews.map((review) => ({
    review,
    findings: findings.filter((f) => f.reviewId === review.id),
  }));
}

/** The last `limit` done runs of each agent (newest first within an agent). */
export async function recentDoneRuns(
  db: Db,
  workspaceId: string,
  agentIds: string[],
  limit: number,
): Promise<{ agentId: string; durationMs: number | null; costUsd: number | null }[]> {
  if (agentIds.length === 0) return [];
  const ranked = db
    .select({
      agentId: t.agentRuns.agentId,
      durationMs: t.agentRuns.durationMs,
      costUsd: t.agentRuns.costUsd,
      rn: sql<number>`row_number() over (partition by ${t.agentRuns.agentId} order by ${t.agentRuns.ranAt} desc)`.as(
        'rn',
      ),
    })
    .from(t.agentRuns)
    .where(
      and(
        eq(t.agentRuns.workspaceId, workspaceId),
        inArray(t.agentRuns.agentId, agentIds),
        eq(t.agentRuns.status, 'done'),
      ),
    )
    .as('ranked');
  const rows = await db
    .select({ agentId: ranked.agentId, durationMs: ranked.durationMs, costUsd: ranked.costUsd })
    .from(ranked)
    .where(lte(ranked.rn, limit));
  return rows.flatMap((r) =>
    r.agentId ? [{ agentId: r.agentId, durationMs: r.durationMs, costUsd: r.costUsd }] : [],
  );
}
