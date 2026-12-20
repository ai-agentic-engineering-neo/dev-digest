import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Db, DbExecutor } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { ActiveRun, RunSummary, RunTrace } from '@devdigest/shared';

// ---- in-flight / history --------------------------------------------------

/** In-flight runs for a PR (status='running') — the server-side source of
 *  truth for "which agents are running now". Joined with the agent name. */
export async function activeRunsForPull(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<ActiveRun[]> {
  const rows = await db
    .select({
      id: t.agentRuns.id,
      agentId: t.agentRuns.agentId,
      ranAt: t.agentRuns.ranAt,
      agentName: t.agents.name,
    })
    .from(t.agentRuns)
    .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
    .where(
      and(
        eq(t.agentRuns.workspaceId, workspaceId),
        eq(t.agentRuns.prId, prId),
        eq(t.agentRuns.status, 'running'),
      ),
    );
  return rows.map((r) => ({
    run_id: r.id,
    agent_id: r.agentId,
    agent_name: r.agentName ?? null,
    ran_at: r.ranAt ? r.ranAt.toISOString() : null,
  }));
}

/** All runs for a PR (any status), newest first — the PR run history. */
export async function listRunsForPull(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<RunSummary[]> {
  const rows = await db
    .select({ run: t.agentRuns, agentName: t.agents.name })
    .from(t.agentRuns)
    .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
    .where(and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.prId, prId)))
    .orderBy(desc(t.agentRuns.ranAt));
  return rows.map(({ run, agentName }) => ({
    run_id: run.id,
    agent_id: run.agentId,
    agent_name: agentName ?? null,
    provider: run.provider,
    model: run.model,
    status: run.status,
    error: run.error,
    duration_ms: run.durationMs,
    tokens_in: run.tokensIn,
    tokens_out: run.tokensOut,
    cost_usd: run.costUsd,
    findings_count: run.findingsCount,
    grounding: run.grounding,
    ran_at: run.ranAt ? run.ranAt.toISOString() : null,
    score: run.score,
    blockers: run.blockers,
  }));
}

/**
 * Delete one agent run. Workspace-scoped. Its trace and the review it produced
 * (and that review's findings) go with it through FK cascades.
 */
export async function deleteAgentRun(
  db: Db,
  workspaceId: string,
  runId: string,
): Promise<boolean> {
  const rows = await db
    .delete(t.agentRuns)
    .where(and(eq(t.agentRuns.id, runId), eq(t.agentRuns.workspaceId, workspaceId)))
    .returning({ id: t.agentRuns.id });
  return rows.length > 0;
}

/** A run's status in the workspace; undefined when there is no such run. */
export async function getRunStatus(
  db: Db,
  workspaceId: string,
  runId: string,
): Promise<{ status: string | null } | undefined> {
  const [row] = await db
    .select({ status: t.agentRuns.status })
    .from(t.agentRuns)
    .where(and(eq(t.agentRuns.id, runId), eq(t.agentRuns.workspaceId, workspaceId)));
  return row;
}

/** Mark a still-running run as cancelled (no-op if it already finished). */
export async function cancelRunIfRunning(db: Db, runId: string): Promise<boolean> {
  const rows = await db
    .update(t.agentRuns)
    .set({ status: 'cancelled' })
    .where(and(eq(t.agentRuns.id, runId), eq(t.agentRuns.status, 'running')))
    .returning({ id: t.agentRuns.id });
  return rows.length > 0;
}

/** On boot: any run still 'running' is orphaned (its process died / restarted),
 *  so mark it failed. Prevents permanently stuck "running" runs in the UI. */
export async function reapStaleRunningRuns(db: Db): Promise<number> {
  const rows = await db
    .update(t.agentRuns)
    .set({ status: 'failed' })
    .where(eq(t.agentRuns.status, 'running'))
    .returning({ id: t.agentRuns.id });
  return rows.length;
}

// ---- observability: agent_runs + run_traces -------------------------------

/** Create an agent_runs row in `running` state; returns its id (= the runId). */
export async function createAgentRun(
  db: Db,
  values: {
    workspaceId: string;
    agentId: string | null;
    prId: string;
    provider: string | null;
    model: string | null;
  },
): Promise<string> {
  const [row] = await db
    .insert(t.agentRuns)
    .values({
      workspaceId: values.workspaceId,
      agentId: values.agentId,
      prId: values.prId,
      provider: values.provider,
      model: values.model,
      status: 'running',
      source: 'local',
    })
    .returning({ id: t.agentRuns.id });
  return row!.id;
}

/**
 * Record a run's terminal state. Only a run still `running` is updated, so a
 * run the user cancelled (or the boot reaper failed) is never flipped back.
 * Returns false when the row was no longer running and nothing changed.
 */
export async function completeAgentRun(
  db: DbExecutor,
  runId: string,
  values: {
    status: 'done' | 'failed' | 'cancelled';
    durationMs: number;
    tokensIn: number;
    tokensOut: number;
    /** USD cost; null when unknown or the run did not complete. */
    costUsd: number | null;
    findingsCount: number;
    grounding: string;
    /** Review score (0-100); null on failed/cancelled runs. */
    score?: number | null;
    /** Findings that tripped the agent's gate; 0 on failed/cancelled runs. */
    blockers?: number | null;
    /** Failure reason (status='failed') / cancellation note. Null clears it. */
    error?: string | null;
  },
): Promise<boolean> {
  const rows = await db
    .update(t.agentRuns)
    .set({
      status: values.status,
      durationMs: values.durationMs,
      tokensIn: values.tokensIn,
      tokensOut: values.tokensOut,
      costUsd: values.costUsd,
      findingsCount: values.findingsCount,
      grounding: values.grounding,
      score: values.score ?? null,
      blockers: values.blockers ?? null,
      error: values.error ?? null,
    })
    .where(and(eq(t.agentRuns.id, runId), eq(t.agentRuns.status, 'running')))
    .returning({ id: t.agentRuns.id });
  return rows.length > 0;
}

/** Persist the WHOLE run log as ONE document. PK = runId → agent_runs. */
export async function saveRunTrace(db: DbExecutor, runId: string, trace: RunTrace): Promise<void> {
  await db
    .insert(t.runTraces)
    .values({ runId, trace })
    .onConflictDoUpdate({ target: t.runTraces.runId, set: { trace } });
}

export async function getRunTrace(db: Db, runId: string): Promise<RunTrace | undefined> {
  const [row] = await db.select().from(t.runTraces).where(eq(t.runTraces.runId, runId));
  return row ? (row.trace as RunTrace) : undefined;
}

/**
 * Stored run costs for these PRs. Running/failed/cancelled runs and runs with
 * an unknown price store null and are left out.
 */
export async function runCostsForPulls(
  db: Db,
  prIds: string[],
): Promise<{ prId: string; costUsd: number }[]> {
  if (prIds.length === 0) return [];
  const rows = await db
    .select({ prId: t.agentRuns.prId, costUsd: t.agentRuns.costUsd })
    .from(t.agentRuns)
    .where(and(inArray(t.agentRuns.prId, prIds), isNotNull(t.agentRuns.costUsd)));
  return rows.flatMap((r) => (r.prId && r.costUsd != null ? [{ prId: r.prId, costUsd: r.costUsd }] : []));
}

// ---- estimates (multi-agent) ------------------------------------------------

/** A finished local run with known duration and cost: one sample of an estimate. */
export interface EstimateRunRow {
  prId: string;
  status: string;
  source: 'local' | 'ci';
  model: string | null;
  durationMs: number;
  costUsd: number;
  ranAt: string;
}

/**
 * Past runs of one agent's current model: the newest on `prId` and the newest
 * `limit` on any PR. Only `done` local runs with a known duration and cost.
 * The provider is ignored: "current model" is the model name alone.
 */
export async function estimateRunsForAgent(
  db: Db,
  workspaceId: string,
  agentId: string,
  model: string,
  prId: string,
  limit: number,
): Promise<{ thisPr: EstimateRunRow | null; recent: EstimateRunRow[] }> {
  const base = and(
    eq(t.agentRuns.workspaceId, workspaceId),
    eq(t.agentRuns.agentId, agentId),
    eq(t.agentRuns.status, 'done'),
    eq(t.agentRuns.source, 'local'),
    eq(t.agentRuns.model, model),
    isNotNull(t.agentRuns.durationMs),
    isNotNull(t.agentRuns.costUsd),
    isNotNull(t.agentRuns.prId),
  );
  const toRow = (r: typeof t.agentRuns.$inferSelect): EstimateRunRow => ({
    prId: r.prId as string,
    status: r.status as string,
    source: r.source,
    model: r.model,
    durationMs: r.durationMs as number,
    costUsd: r.costUsd as number,
    ranAt: r.ranAt.toISOString(),
  });
  const [thisPrRows, recentRows] = await Promise.all([
    db
      .select()
      .from(t.agentRuns)
      .where(and(base, eq(t.agentRuns.prId, prId)))
      .orderBy(desc(t.agentRuns.ranAt))
      .limit(1),
    db.select().from(t.agentRuns).where(base).orderBy(desc(t.agentRuns.ranAt)).limit(limit),
  ]);
  return { thisPr: thisPrRows[0] ? toRow(thisPrRows[0]) : null, recent: recentRows.map(toRow) };
}
