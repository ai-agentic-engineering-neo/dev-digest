import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import {
  EvalCaseMeta,
  EvalConfigSnapshot,
  EvalDroppedFinding,
  EvalExpectation,
  Finding,
  type EvalCase,
  type EvalCaseLastResult,
  type EvalCasePatch,
  type EvalMetrics,
  type EvalRunDetail,
  type EvalRunSummary,
} from '@devdigest/shared';
import { INTERRUPTED_ERROR } from './constants.js';
import type {
  CaseResultWrite,
  EvalCaseStore,
  EvalRunStore,
  FrozenCase,
  NewCaseValues,
  NewEvalRun,
  RunFinish,
} from './ports.js';

type CaseRow = typeof t.evalCases.$inferSelect;
type RunRow = typeof t.evalRuns.$inferSelect;

const Expectations = z.array(EvalExpectation);
const Predictions = z.array(Finding);
const Dropped = z.array(EvalDroppedFinding);
const Matched = z.array(z.number().int());

// ---- row -> contract mappers (rows stop in this file) -----------------------------

function toCase(row: CaseRow, last: EvalCaseLastResult | null): EvalCase {
  return {
    id: row.id,
    owner_id: row.ownerId,
    name: row.name,
    kind: row.kind,
    status: row.status,
    version: row.version,
    input_diff: row.inputDiff ?? '',
    input_meta: EvalCaseMeta.parse(row.inputMeta ?? { title: '', body: '' }),
    expected_output: Expectations.parse(row.expectedOutput ?? []),
    notes: row.notes,
    source_finding_id: row.sourceFindingId,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    last_result: last,
  };
}

function toMetrics(row: RunRow): EvalMetrics | null {
  if (row.casesScored === null) return null;
  return {
    recall: row.recall,
    precision: row.precision,
    grounding_pass_rate: row.groundingPassRate,
    invalid_citations: row.invalidCitations ?? 0,
    unlabeled_count: row.unlabeledCount ?? 0,
    cases_passed: row.casesPassed ?? 0,
    cases_scored: row.casesScored,
    cases_errored: row.casesErrored ?? 0,
  };
}

function toSummary(row: RunRow): EvalRunSummary {
  return {
    id: row.id,
    agent_id: row.agentId,
    scope: row.scope,
    label: row.label,
    status: row.status,
    error: row.error,
    started_at: row.ranAt.toISOString(),
    finished_at: row.finishedAt?.toISOString() ?? null,
    provider: row.provider as EvalRunSummary['provider'],
    model: row.model,
    agent_version: row.agentVersion,
    dataset_version: row.datasetVersion,
    case_count: row.caseCount,
    metrics: toMetrics(row),
    cost_usd: row.costUsd,
    duration_ms: row.durationMs,
  };
}

/** A unique violation on the one-running-run-per-agent index (the driver error may be wrapped). */
function isRunningConflict(err: unknown): boolean {
  for (let e = err as { code?: string; constraint_name?: string; cause?: unknown } | undefined; e; ) {
    if (e.code === '23505' && e.constraint_name === 'eval_runs_one_running_per_agent') return true;
    e = e.cause as typeof e;
  }
  return false;
}

export class EvalRepository implements EvalCaseStore, EvalRunStore {
  constructor(private db: Db) {}

  // ---- cases -----------------------------------------------------------------------

  /** Latest non-pending result per case, from any run of the workspace. */
  private async lastResults(workspaceId: string, caseIds: string[]): Promise<Map<string, EvalCaseLastResult>> {
    if (caseIds.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([t.evalRunResults.caseId], {
        caseId: t.evalRunResults.caseId,
        runId: t.evalRunResults.runId,
        status: t.evalRunResults.status,
        expectedCount: t.evalRunResults.expectedCount,
        predictedCount: t.evalRunResults.predictedCount,
        costUsd: t.evalRunResults.costUsd,
        durationMs: t.evalRunResults.durationMs,
        finishedAt: t.evalRunResults.finishedAt,
        scope: t.evalRuns.scope,
        ranAt: t.evalRuns.ranAt,
      })
      .from(t.evalRunResults)
      .innerJoin(t.evalRuns, eq(t.evalRuns.id, t.evalRunResults.runId))
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          inArray(t.evalRunResults.caseId, caseIds),
          sql`${t.evalRunResults.status} <> 'pending'`,
        ),
      )
      .orderBy(t.evalRunResults.caseId, desc(t.evalRunResults.finishedAt));
    return new Map(
      rows.map((r) => [
        r.caseId,
        {
          run_id: r.runId,
          run_scope: r.scope,
          status: r.status as EvalCaseLastResult['status'],
          expected_count: r.expectedCount,
          predicted_count: r.predictedCount ?? 0,
          ran_at: (r.finishedAt ?? r.ranAt).toISOString(),
          duration_ms: r.durationMs,
          cost_usd: r.costUsd,
        },
      ]),
    );
  }

  private async withLast(workspaceId: string, rows: CaseRow[]): Promise<EvalCase[]> {
    const last = await this.lastResults(
      workspaceId,
      rows.map((r) => r.id),
    );
    return rows.map((r) => toCase(r, last.get(r.id) ?? null));
  }

  private caseScope(workspaceId: string) {
    return and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.ownerKind, 'agent'));
  }

  async listForAgent(workspaceId: string, agentId: string): Promise<EvalCase[]> {
    const rows = await this.db
      .select()
      .from(t.evalCases)
      .where(and(this.caseScope(workspaceId), eq(t.evalCases.ownerId, agentId)))
      .orderBy(desc(t.evalCases.createdAt), desc(t.evalCases.id));
    return this.withLast(workspaceId, rows);
  }

  async get(workspaceId: string, id: string): Promise<EvalCase | undefined> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(this.caseScope(workspaceId), eq(t.evalCases.id, id)));
    return row && (await this.withLast(workspaceId, [row]))[0];
  }

  async bySourceFinding(
    workspaceId: string,
    findingId: string,
  ): Promise<{ id: string; owner_id: string } | undefined> {
    const [row] = await this.db
      .select({ id: t.evalCases.id, ownerId: t.evalCases.ownerId })
      .from(t.evalCases)
      .where(and(this.caseScope(workspaceId), eq(t.evalCases.sourceFindingId, findingId)));
    return row && { id: row.id, owner_id: row.ownerId };
  }

  async insert(workspaceId: string, agentId: string, v: NewCaseValues): Promise<EvalCase> {
    const [row] = await this.db
      .insert(t.evalCases)
      .values({
        workspaceId,
        ownerKind: 'agent',
        ownerId: agentId,
        name: v.name,
        kind: v.kind,
        status: v.status,
        version: 1,
        sourceFindingId: v.source_finding_id,
        inputDiff: v.input_diff,
        inputMeta: v.input_meta,
        expectedOutput: v.expected_output,
        notes: v.notes,
      })
      .returning();
    return toCase(row!, null);
  }

  async update(workspaceId: string, id: string, p: EvalCasePatch): Promise<EvalCase | undefined> {
    const [row] = await this.db
      .update(t.evalCases)
      .set({
        ...(p.name !== undefined ? { name: p.name } : {}),
        ...(p.kind !== undefined ? { kind: p.kind } : {}),
        ...(p.status !== undefined ? { status: p.status } : {}),
        ...(p.input_diff !== undefined ? { inputDiff: p.input_diff } : {}),
        ...(p.input_meta !== undefined ? { inputMeta: p.input_meta } : {}),
        ...(p.expected_output !== undefined ? { expectedOutput: p.expected_output } : {}),
        ...(p.notes !== undefined ? { notes: p.notes } : {}),
        version: sql`${t.evalCases.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(this.caseScope(workspaceId), eq(t.evalCases.id, id)))
      .returning();
    return row && (await this.withLast(workspaceId, [row]))[0];
  }

  async remove(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.evalCases)
      .where(and(this.caseScope(workspaceId), eq(t.evalCases.id, id)))
      .returning({ id: t.evalCases.id });
    return rows.length > 0;
  }

  async activeForAgent(workspaceId: string, agentId: string): Promise<EvalCase[]> {
    const rows = await this.db
      .select()
      .from(t.evalCases)
      .where(
        and(this.caseScope(workspaceId), eq(t.evalCases.ownerId, agentId), eq(t.evalCases.status, 'active')),
      )
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
    return rows.map((r) => toCase(r, null));
  }

  async countByAgent(workspaceId: string): Promise<{ agentId: string; total: number; active: number }[]> {
    const rows = await this.db
      .select({
        agentId: t.evalCases.ownerId,
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${t.evalCases.status} = 'active')::int`,
      })
      .from(t.evalCases)
      .where(this.caseScope(workspaceId))
      .groupBy(t.evalCases.ownerId);
    return rows.map((r) => ({ agentId: r.agentId, total: Number(r.total), active: Number(r.active) }));
  }

  // ---- runs ------------------------------------------------------------------------

  async hasRunning(agentId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: t.evalRuns.id })
      .from(t.evalRuns)
      .where(and(eq(t.evalRuns.agentId, agentId), eq(t.evalRuns.status, 'running')))
      .limit(1);
    return row !== undefined;
  }

  async startRun(
    v: NewEvalRun,
    frozen: readonly FrozenCase[],
  ): Promise<{ run: EvalRunSummary } | { conflict: true }> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(t.evalRuns)
          .values({
            workspaceId: v.workspaceId,
            agentId: v.agentId,
            scope: v.scope,
            label: v.label,
            status: 'running',
            provider: v.provider,
            model: v.model,
            agentVersion: v.agentVersion,
            datasetVersion: v.datasetVersion,
            configSnapshot: v.config,
            caseCount: frozen.length,
          })
          .returning();
        if (frozen.length > 0) {
          await tx.insert(t.evalRunResults).values(
            frozen.map((c, position) => ({
              runId: row!.id,
              caseId: c.id,
              position,
              caseVersion: c.version,
              caseSnapshot: {
                name: c.name,
                kind: c.kind,
                input_diff: c.input_diff,
                input_meta: c.input_meta,
                expected_output: c.expected_output,
              },
              status: 'pending' as const,
              expectedCount: c.expected_output.length,
            })),
          );
        }
        return { run: toSummary(row!) };
      });
    } catch (err) {
      if (isRunningConflict(err)) return { conflict: true };
      throw err;
    }
  }

  async saveCaseResult(runId: string, position: number, r: CaseResultWrite): Promise<void> {
    await this.db
      .update(t.evalRunResults)
      .set({
        status: r.status,
        error: r.error,
        predictions: r.predictions,
        dropped: r.dropped,
        matched: r.matched,
        predictedCount: r.predictedCount,
        costUsd: r.costUsd,
        durationMs: r.durationMs,
        finishedAt: r.finishedAt,
      })
      .where(and(eq(t.evalRunResults.runId, runId), eq(t.evalRunResults.position, position)));
  }

  async finishRun(runId: string, v: RunFinish): Promise<void> {
    const m = v.metrics;
    await this.db
      .update(t.evalRuns)
      .set({
        status: v.status,
        error: v.error,
        finishedAt: v.finishedAt,
        durationMs: v.durationMs,
        costUsd: v.costUsd,
        recall: m?.recall ?? null,
        precision: m?.precision ?? null,
        groundingPassRate: m?.grounding_pass_rate ?? null,
        invalidCitations: m?.invalid_citations ?? null,
        unlabeledCount: m?.unlabeled_count ?? null,
        casesPassed: m?.cases_passed ?? null,
        casesScored: m?.cases_scored ?? null,
        casesErrored: m?.cases_errored ?? null,
      })
      .where(and(eq(t.evalRuns.id, runId), eq(t.evalRuns.status, 'running')));
  }

  async getDetail(workspaceId: string, runId: string): Promise<EvalRunDetail | undefined> {
    const [run] = await this.db
      .select()
      .from(t.evalRuns)
      .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.id, runId)));
    if (!run) return undefined;
    const results = await this.db
      .select()
      .from(t.evalRunResults)
      .where(eq(t.evalRunResults.runId, runId))
      .orderBy(asc(t.evalRunResults.position));
    const Snap = z.object({ name: z.string(), kind: z.enum(['must_find', 'must_not_flag']), expected_output: Expectations });
    return {
      ...toSummary(run),
      config: EvalConfigSnapshot.parse(run.configSnapshot),
      cases: results.map((r) => {
        const snap = Snap.parse(r.caseSnapshot);
        return {
          case_id: r.caseId,
          position: r.position,
          name: snap.name,
          kind: snap.kind,
          version: r.caseVersion,
          expectations: snap.expected_output,
          status: r.status,
          error: r.error,
          predictions: Predictions.parse(r.predictions ?? []),
          dropped: Dropped.parse(r.dropped ?? []),
          matched: Matched.parse(r.matched ?? []),
          expected_count: r.expectedCount,
          predicted_count: r.predictedCount ?? 0,
          cost_usd: r.costUsd,
          duration_ms: r.durationMs,
        };
      }),
    };
  }

  private async runs(where: ReturnType<typeof and>, limit?: number): Promise<EvalRunSummary[]> {
    const q = this.db.select().from(t.evalRuns).where(where).orderBy(desc(t.evalRuns.ranAt));
    return (limit === undefined ? await q : await q.limit(limit)).map(toSummary);
  }

  listRunsForAgent(workspaceId: string, agentId: string, limit: number): Promise<EvalRunSummary[]> {
    return this.runs(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.agentId, agentId)), limit);
  }

  listSince(workspaceId: string, agentId: string, sinceIso: string, limit: number): Promise<EvalRunSummary[]> {
    return this.runs(
      and(
        eq(t.evalRuns.workspaceId, workspaceId),
        eq(t.evalRuns.agentId, agentId),
        gte(t.evalRuns.ranAt, new Date(sinceIso)),
      ),
      limit,
    );
  }

  doneSuiteSince(workspaceId: string, agentId: string, sinceIso: string): Promise<EvalRunSummary[]> {
    return this.runs(
      and(
        eq(t.evalRuns.workspaceId, workspaceId),
        eq(t.evalRuns.agentId, agentId),
        eq(t.evalRuns.scope, 'suite'),
        eq(t.evalRuns.status, 'done'),
        gte(t.evalRuns.ranAt, new Date(sinceIso)),
      ),
    );
  }

  latestDoneSuite(workspaceId: string, agentId: string, n: number): Promise<EvalRunSummary[]> {
    return this.runs(
      and(
        eq(t.evalRuns.workspaceId, workspaceId),
        eq(t.evalRuns.agentId, agentId),
        eq(t.evalRuns.scope, 'suite'),
        eq(t.evalRuns.status, 'done'),
      ),
      n,
    );
  }

  recent(workspaceId: string, limit: number): Promise<EvalRunSummary[]> {
    return this.runs(eq(t.evalRuns.workspaceId, workspaceId), limit);
  }

  async failInterrupted(now: Date): Promise<number> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({ status: 'failed', error: INTERRUPTED_ERROR, finishedAt: now })
      .where(eq(t.evalRuns.status, 'running'))
      .returning({ id: t.evalRuns.id });
    return rows.length;
  }
}
