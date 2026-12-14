import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { EvalExpectation, EvalMetrics } from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';
import type { EvalRunStore } from './ports.js';
import { EVAL_PAGE_SIZE, SPARKLINE_RUNS } from './constants.js';
import { buildCaseResults } from './helpers.js';
import type {
  CaseLastResult,
  CasePatchRecord,
  EvalCaseRecord,
  FinishRecord,
  FindingPreviewSource,
  FrozenRun,
  FrozenSkill,
  NewCaseRecord,
  EvalOwner,
  NewRunRecord,
  ResultRecord,
  RunDetailRecord,
  RunRecord,
  SkillRunRecord,
} from './types.js';

/** A Drizzle transaction handle; opaque to the service. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Exec = Db | Tx;

type CaseRow = typeof t.evalCases.$inferSelect;

function toCase(r: CaseRow): EvalCaseRecord {
  return {
    id: r.id,
    agentId: r.agentId,
    skillId: r.skillId,
    name: r.name,
    status: r.status,
    inputDiff: r.inputDiff,
    inputFiles: r.inputFiles,
    prMeta: r.inputMeta,
    expectations: r.expectedOutput,
    sourceFindingId: r.sourceFindingId,
    notes: r.notes,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** Run columns WITHOUT the (large) snapshot; skills are extracted in SQL. */
const runCols = {
  id: t.evalRuns.id,
  workspaceId: t.evalRuns.workspaceId,
  agentId: t.evalRuns.agentId,
  agentName: t.agents.name,
  status: t.evalRuns.status,
  reason: t.evalRuns.reason,
  startedAt: t.evalRuns.startedAt,
  finishedAt: t.evalRuns.finishedAt,
  agentVersion: t.evalRuns.agentVersion,
  provider: t.evalRuns.provider,
  model: t.evalRuns.model,
  strategy: t.evalRuns.strategy,
  skills: sql<FrozenSkill[]>`${t.evalRuns.snapshot}->'skills'`.mapWith((v) =>
    typeof v === 'string' ? JSON.parse(v) : (v ?? []),
  ),
  datasetVersion: t.evalRuns.datasetVersion,
  caseCount: t.evalRuns.caseCount,
  trials: t.evalRuns.trials,
  progressCompleted: t.evalRuns.progressCompleted,
  progressTotal: t.evalRuns.progressTotal,
  recall: t.evalRuns.recall,
  precision: t.evalRuns.precision,
  groundingPassRate: t.evalRuns.groundingPassRate,
  casesPassed: t.evalRuns.casesPassed,
  casesScored: t.evalRuns.casesScored,
  invalidCitations: t.evalRuns.invalidCitations,
  unlabelledFindings: t.evalRuns.unlabelledFindings,
  costUsd: t.evalRuns.costUsd,
  costPartial: t.evalRuns.costPartial,
};
/** Skill runs: host identity comes from the frozen snapshot, never from a live join. */
const skillRunCols = {
  ...runCols,
  agentId: sql<string>`${t.evalRuns.snapshot}->'host'->>'id'`,
  agentName: sql<string>`${t.evalRuns.snapshot}->'host'->>'name'`,
  skillId: t.evalRuns.skillId,
  hostDeleted: sql<boolean>`${t.evalRuns.hostAgentId} IS NULL`,
  skill: sql<FrozenSkill>`${t.evalRuns.snapshot}->'skills'->0`.mapWith((v) =>
    typeof v === 'string' ? JSON.parse(v) : v,
  ),
};
type RunColsRow = RunRecord & {
  skills: FrozenSkill[];
  recall: number | null;
  precision: number | null;
  groundingPassRate: number | null;
  casesPassed: number;
  casesScored: number;
  invalidCitations: number;
  unlabelledFindings: number;
};

function toRun(r: unknown): RunRecord {
  const x = r as unknown as RunColsRow;
  const metrics: EvalMetrics | null =
    x.status === 'running'
      ? null
      : {
          recall: x.recall,
          precision: x.precision,
          grounding_pass_rate: x.groundingPassRate,
          cases_passed: x.casesPassed,
          cases_scored: x.casesScored,
          invalid_citations: x.invalidCitations,
          unlabelled_findings: x.unlabelledFindings,
        };
  return {
    id: x.id,
    workspaceId: x.workspaceId,
    agentId: x.agentId,
    agentName: x.agentName,
    status: x.status,
    reason: x.reason,
    startedAt: x.startedAt,
    finishedAt: x.finishedAt,
    agentVersion: x.agentVersion,
    provider: x.provider as RunRecord['provider'],
    model: x.model,
    strategy: x.strategy,
    skills: x.skills.map((s) => ({ id: s.id, name: s.name, version: s.version })),
    datasetVersion: x.datasetVersion,
    caseCount: x.caseCount,
    trials: x.trials,
    progressCompleted: x.progressCompleted,
    progressTotal: x.progressTotal,
    metrics,
    costUsd: x.costUsd,
    costPartial: x.costPartial,
  };
}

function toSkillRun(r: unknown): SkillRunRecord {
  const x = r as { skillId: string; hostDeleted: boolean; skill: FrozenSkill };
  return {
    ...toRun(r),
    skillId: x.skillId,
    hostDeleted: x.hostDeleted,
    skill: { id: x.skill.id, name: x.skill.name, version: x.skill.version },
  };
}

function ownerWhere(owner: EvalOwner) {
  return owner.kind === 'agent'
    ? eq(t.evalRuns.agentId, owner.agentId)
    : eq(t.evalRuns.skillId, owner.skillId);
}

function caseOwnerWhere(owner: EvalOwner) {
  return owner.kind === 'agent'
    ? eq(t.evalCases.agentId, owner.agentId)
    : eq(t.evalCases.skillId, owner.skillId);
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}

const FINISHED = ['succeeded', 'partial'] as const;

/** Eval data access. The only code that knows the eval tables. */
export class EvalRepository implements EvalRunStore {
  constructor(private db: Db) {}

  /** The service owns the unit of work; the repository only supplies the handle. */
  withTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  // ---- preview / links -----------------------------------------------------

  async loadFindingPreview(
    workspaceId: string,
    findingId: string,
  ): Promise<FindingPreviewSource | undefined> {
    const [row] = await this.db
      .select({ finding: t.findings, review: t.reviews, pull: t.pullRequests })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.reviews.prId))
      .where(and(eq(t.findings.id, findingId), eq(t.pullRequests.workspaceId, workspaceId)));
    if (!row) return undefined;
    const files = await this.db
      .select({ path: t.prFiles.path, patch: t.prFiles.patch })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, row.pull.id))
      .orderBy(asc(t.prFiles.path));
    const agentId = row.review.agentId;
    const [agent] = agentId
      ? await this.db
          .select({ id: t.agents.id, name: t.agents.name })
          .from(t.agents)
          .where(and(eq(t.agents.id, agentId), eq(t.agents.workspaceId, workspaceId)))
      : [];
    const [existing] = await this.db
      .select({ id: t.evalCases.id })
      .from(t.evalCases)
      .where(eq(t.evalCases.sourceFindingId, findingId));
    const names = agent
      ? await this.db
          .select({ name: t.evalCases.name })
          .from(t.evalCases)
          .where(eq(t.evalCases.agentId, agent.id))
      : [];
    return {
      finding: {
        id: row.finding.id,
        title: row.finding.title,
        file: row.finding.file,
        startLine: row.finding.startLine,
        endLine: row.finding.endLine,
        severity: row.finding.severity as 'CRITICAL' | 'WARNING' | 'SUGGESTION',
        category: row.finding.category,
        acceptedAt: row.finding.acceptedAt,
        dismissedAt: row.finding.dismissedAt,
        reviewAgentId: agentId,
      },
      pull: { id: row.pull.id, title: row.pull.title, body: row.pull.body },
      files,
      agent: agent ?? null,
      existingCaseId: existing?.id ?? null,
      existingNames: names.map((n) => n.name),
    };
  }

  /** Finding → case links for every finding of a PR (workspace-scoped). */
  async linksForPull(
    workspaceId: string,
    prId: string,
  ): Promise<{ findingId: string; caseId: string }[]> {
    const rows = await this.db
      .select({ findingId: t.evalCases.sourceFindingId, caseId: t.evalCases.id })
      .from(t.evalCases)
      .innerJoin(t.findings, eq(t.findings.id, t.evalCases.sourceFindingId))
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.reviews.prId))
      .where(and(eq(t.reviews.prId, prId), eq(t.pullRequests.workspaceId, workspaceId)));
    return rows.flatMap((r) => (r.findingId ? [{ findingId: r.findingId, caseId: r.caseId }] : []));
  }

  // ---- cases ---------------------------------------------------------------

  /** Insert; a unique conflict becomes a 409 AppError (no aborted transaction). */
  async insertCase(rec: NewCaseRecord, tx: Exec = this.db): Promise<EvalCaseRecord> {
    const [row] = await tx
      .insert(t.evalCases)
      .values({
        workspaceId: rec.workspaceId,
        ownerKind: rec.skillId ? 'skill' : 'agent',
        agentId: rec.agentId,
        skillId: rec.skillId,
        name: rec.name,
        status: rec.status,
        inputDiff: rec.inputDiff,
        inputFiles: rec.inputFiles,
        inputMeta: rec.prMeta,
        expectedOutput: rec.expectations,
        notes: rec.notes,
        sourceFindingId: rec.sourceFindingId,
      })
      .onConflictDoNothing()
      .returning();
    if (row) return toCase(row);
    if (rec.sourceFindingId) {
      const [dup] = await tx
        .select({ id: t.evalCases.id })
        .from(t.evalCases)
        .where(eq(t.evalCases.sourceFindingId, rec.sourceFindingId));
      if (dup) {
        throw new AppError('eval_case_exists', 'An eval case already exists for this finding', 409, {
          case_id: dup.id,
        });
      }
    }
    throw new AppError('eval_case_name_taken', `A case named "${rec.name}" already exists`, 409);
  }

  async getCase(workspaceId: string, id: string, tx: Exec = this.db): Promise<EvalCaseRecord | undefined> {
    const [row] = await tx
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.id, id), eq(t.evalCases.workspaceId, workspaceId)));
    return row ? toCase(row) : undefined;
  }

  async listCases(workspaceId: string, agentId: string): Promise<EvalCaseRecord[]> {
    const rows = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.agentId, agentId)))
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.name));
    return rows.map(toCase);
  }

  async listSkillCases(workspaceId: string, skillId: string): Promise<EvalCaseRecord[]> {
    const rows = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.skillId, skillId)))
      .orderBy(asc(t.evalCases.name));
    return rows.map(toCase);
  }

  async confirmedCases(workspaceId: string, owner: EvalOwner, tx: Exec = this.db): Promise<EvalCaseRecord[]> {
    const rows = await tx
      .select()
      .from(t.evalCases)
      .where(
        and(
          eq(t.evalCases.workspaceId, workspaceId),
          caseOwnerWhere(owner),
          eq(t.evalCases.status, 'confirmed'),
        ),
      )
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.name));
    return rows.map(toCase);
  }

  async confirmedCounts(workspaceId: string): Promise<Map<string, number>> {
    const rows = await this.db
      .select({ agentId: t.evalCases.agentId, n: sql<number>`count(*)::int` })
      .from(t.evalCases)
      .where(
        and(
          eq(t.evalCases.workspaceId, workspaceId),
          eq(t.evalCases.ownerKind, 'agent'),
          eq(t.evalCases.status, 'confirmed'),
        ),
      )
      .groupBy(t.evalCases.agentId);
    return new Map(rows.flatMap((r) => (r.agentId ? [[r.agentId, r.n] as [string, number]] : [])));
  }

  async updateCase(
    workspaceId: string,
    id: string,
    patch: CasePatchRecord,
    at: Date,
    tx: Exec = this.db,
  ): Promise<EvalCaseRecord | undefined> {
    try {
      const [row] = await tx
        .update(t.evalCases)
        .set({
          updatedAt: at,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.inputDiff !== undefined ? { inputDiff: patch.inputDiff } : {}),
          ...(patch.inputFiles !== undefined ? { inputFiles: patch.inputFiles } : {}),
          ...(patch.prMeta !== undefined ? { inputMeta: patch.prMeta } : {}),
          ...(patch.expectations !== undefined ? { expectedOutput: patch.expectations } : {}),
          ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        })
        .where(and(eq(t.evalCases.id, id), eq(t.evalCases.workspaceId, workspaceId)))
        .returning();
      return row ? toCase(row) : undefined;
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new AppError('eval_case_name_taken', 'A case with this name already exists', 409);
      }
      throw err;
    }
  }

  async deleteCase(workspaceId: string, id: string, tx: Exec = this.db): Promise<boolean> {
    const rows = await tx
      .delete(t.evalCases)
      .where(and(eq(t.evalCases.id, id), eq(t.evalCases.workspaceId, workspaceId)))
      .returning({ id: t.evalCases.id });
    return rows.length > 0;
  }

  /** Upsert +1 and return the new version. */
  async bumpDatasetVersion(workspaceId: string, owner: EvalOwner, tx: Exec = this.db): Promise<number> {
    if (owner.kind === 'agent') {
      const [row] = await tx
        .insert(t.evalDatasets)
        .values({ agentId: owner.agentId, workspaceId, version: 1 })
        .onConflictDoUpdate({
          target: t.evalDatasets.agentId,
          set: { version: sql`${t.evalDatasets.version} + 1` },
        })
        .returning({ version: t.evalDatasets.version });
      return row!.version;
    }
    const [row] = await tx
      .insert(t.evalSkillDatasets)
      .values({ skillId: owner.skillId, workspaceId, version: 1 })
      .onConflictDoUpdate({
        target: t.evalSkillDatasets.skillId,
        set: { version: sql`${t.evalSkillDatasets.version} + 1` },
      })
      .returning({ version: t.evalSkillDatasets.version });
    return row!.version;
  }

  async datasetVersion(owner: EvalOwner, tx: Exec = this.db): Promise<number> {
    if (owner.kind === 'agent') {
      const [row] = await tx
        .select({ version: t.evalDatasets.version })
        .from(t.evalDatasets)
        .where(eq(t.evalDatasets.agentId, owner.agentId));
      return row?.version ?? 0;
    }
    const [row] = await tx
      .select({ version: t.evalSkillDatasets.version })
      .from(t.evalSkillDatasets)
      .where(eq(t.evalSkillDatasets.skillId, owner.skillId));
    return row?.version ?? 0;
  }

  /** Result of each case in the owner's latest finished run. */
  async lastResults(owner: EvalOwner): Promise<Map<string, CaseLastResult>> {
    const [run] = await this.db
      .select({ id: t.evalRuns.id, snapshot: t.evalRuns.snapshot })
      .from(t.evalRuns)
      .where(and(ownerWhere(owner), inArray(t.evalRuns.status, [...FINISHED])))
      .orderBy(desc(t.evalRuns.startedAt))
      .limit(1);
    const out = new Map<string, CaseLastResult>();
    if (!run) return out;
    const results = await this.db
      .select()
      .from(t.evalRunResults)
      .where(eq(t.evalRunResults.runId, run.id));
    for (const c of buildCaseResults(run.snapshot.cases, results)) {
      out.set(c.case_id, {
        caseId: c.case_id,
        runId: run.id,
        status: c.status,
        trialsPassed: c.trials_passed,
        trialsTotal: c.trials_total,
        expectedCount: c.expected_count,
        foundCount: c.found_count,
      });
    }
    return out;
  }

  // ---- runs ----------------------------------------------------------------

  /** Insert a `running` run; the partial unique index makes a second one a 409. */
  async insertRun(rec: NewRunRecord, tx: Exec = this.db): Promise<string> {
    const [row] = await tx
      .insert(t.evalRuns)
      .values({
        workspaceId: rec.workspaceId,
        ownerKind: rec.owner.kind,
        agentId: rec.owner.kind === 'agent' ? rec.owner.agentId : null,
        skillId: rec.owner.kind === 'skill' ? rec.owner.skillId : null,
        hostAgentId: rec.owner.kind === 'skill' ? (rec.hostAgentId ?? null) : null,
        status: 'running',
        trials: rec.trials,
        datasetVersion: rec.datasetVersion,
        caseCount: rec.snapshot.cases.length,
        agentVersion: rec.agentVersion,
        provider: rec.provider,
        model: rec.model,
        strategy: rec.strategy,
        snapshot: rec.snapshot,
        progressTotal: rec.snapshot.cases.length * rec.trials,
      })
      .onConflictDoNothing()
      .returning({ id: t.evalRuns.id });
    if (row) return row.id;
    const running = await this.runningRunId(rec.owner, tx);
    throw new AppError(
      'eval_run_in_progress',
      `A run for this ${rec.owner.kind} is already running`,
      409,
      {
        run_id: running,
      },
    );
  }

  async runningRunId(owner: EvalOwner, tx: Exec = this.db): Promise<string | null> {
    const [row] = await tx
      .select({ id: t.evalRuns.id })
      .from(t.evalRuns)
      .where(and(ownerWhere(owner), eq(t.evalRuns.status, 'running')));
    return row?.id ?? null;
  }

  async getRunRecord(workspaceId: string, id: string): Promise<RunRecord | undefined> {
    const [row] = await this.db
      .select(runCols)
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalRuns.agentId))
      .where(and(eq(t.evalRuns.id, id), eq(t.evalRuns.workspaceId, workspaceId)));
    return row ? toRun(row) : undefined;
  }

  /** A skill run by id (workspace-scoped); agent runs are not returned. */
  async getSkillRunRecord(workspaceId: string, id: string): Promise<SkillRunRecord | undefined> {
    const [row] = await this.db
      .select(skillRunCols)
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.id, id),
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.ownerKind, 'skill'),
        ),
      );
    return row ? toSkillRun(row) : undefined;
  }

  /** Newest runs of a skill (any status). */
  async skillRuns(workspaceId: string, skillId: string, limit: number): Promise<SkillRunRecord[]> {
    const rows = await this.db
      .select(skillRunCols)
      .from(t.evalRuns)
      .where(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.skillId, skillId)))
      .orderBy(desc(t.evalRuns.startedAt), desc(t.evalRuns.id))
      .limit(limit);
    return rows.map(toSkillRun);
  }

  /** The two newest finished runs of a skill. */
  async skillFinishedRuns(workspaceId: string, skillId: string, limit: number): Promise<SkillRunRecord[]> {
    const rows = await this.db
      .select(skillRunCols)
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.skillId, skillId),
          inArray(t.evalRuns.status, [...FINISHED]),
        ),
      )
      .orderBy(desc(t.evalRuns.startedAt), desc(t.evalRuns.id))
      .limit(limit);
    return rows.map(toSkillRun);
  }

  /** Agents of the workspace that have this skill linked. */
  async linkedAgentIds(workspaceId: string, skillId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: t.agents.id })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agents.id, t.agentSkills.agentId))
      .where(and(eq(t.agentSkills.skillId, skillId), eq(t.agents.workspaceId, workspaceId)));
    return rows.map((r) => r.id);
  }

  /**
   * Import step of one transaction: insert `toInsert` (a name conflict counts as
   * skipped), overwrite the cases named in `toReplace`.
   */
  async importCases(
    tx: Tx,
    workspaceId: string,
    skillId: string,
    toInsert: Omit<NewCaseRecord, 'workspaceId' | 'agentId' | 'skillId'>[],
    toReplace: Omit<NewCaseRecord, 'workspaceId' | 'agentId' | 'skillId'>[],
    at: Date,
  ): Promise<{ saved: number; replaced: number; skipped: number }> {
    let saved = 0;
    let replaced = 0;
    let skipped = 0;
    for (const c of toInsert) {
      const [row] = await tx
        .insert(t.evalCases)
        .values({
          workspaceId,
          ownerKind: 'skill',
          agentId: null,
          skillId,
          name: c.name,
          status: 'confirmed',
          inputDiff: c.inputDiff,
          inputFiles: c.inputFiles,
          inputMeta: c.prMeta,
          expectedOutput: c.expectations,
          notes: c.notes,
        })
        .onConflictDoNothing()
        .returning({ id: t.evalCases.id });
      if (row) saved++;
      else skipped++;
    }
    for (const c of toReplace) {
      const rows = await tx
        .update(t.evalCases)
        .set({
          inputDiff: c.inputDiff,
          inputFiles: c.inputFiles,
          inputMeta: c.prMeta,
          expectedOutput: c.expectations,
          notes: c.notes,
          status: 'confirmed',
          updatedAt: at,
        })
        .where(
          and(
            eq(t.evalCases.workspaceId, workspaceId),
            eq(t.evalCases.skillId, skillId),
            eq(t.evalCases.name, c.name),
          ),
        )
        .returning({ id: t.evalCases.id });
      if (rows.length > 0) replaced++;
      else skipped++;
    }
    return { saved, replaced, skipped };
  }

  /** Minimal run view for promote: workspace-scoped, agent must still exist. */
  async getRunForPromote(
    workspaceId: string,
    runId: string,
  ): Promise<{ agentId: string; status: RunRecord['status']; agentVersion: number; systemPrompt: string } | undefined> {
    const [row] = await this.db
      .select({
        agentId: t.agents.id,
        status: t.evalRuns.status,
        agentVersion: t.evalRuns.agentVersion,
        snapshot: t.evalRuns.snapshot,
      })
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalRuns.agentId))
      .where(and(eq(t.evalRuns.id, runId), eq(t.evalRuns.workspaceId, workspaceId)));
    if (!row) return undefined;
    return {
      agentId: row.agentId,
      status: row.status,
      agentVersion: row.agentVersion,
      systemPrompt: row.snapshot.system_prompt,
    };
  }

  async getRunDetail(workspaceId: string, id: string): Promise<RunDetailRecord | undefined> {
    const run = (await this.getRunRecord(workspaceId, id)) ?? (await this.getSkillRunRecord(workspaceId, id));
    if (!run) return undefined;
    const [snap] = await this.db
      .select({ snapshot: t.evalRuns.snapshot })
      .from(t.evalRuns)
      .where(eq(t.evalRuns.id, id));
    const rows = await this.db
      .select()
      .from(t.evalRunResults)
      .where(eq(t.evalRunResults.runId, id))
      .orderBy(asc(t.evalRunResults.trial));
    return {
      ...run,
      systemPrompt: snap!.snapshot.system_prompt,
      results: rows.map(
        (r): ResultRecord => ({
          caseId: r.caseId,
          caseName: r.caseName,
          trial: r.trial,
          status: r.status,
          error: r.error,
          findings: r.findings,
          groundedCount: r.groundedCount,
          droppedCount: r.droppedCount,
          outcomes: r.outcomes,
          durationMs: r.durationMs,
          costUsd: r.costUsd,
        }),
      ),
    };
  }

  /** Frozen case list of a run (for folding result rows into per-case results). */
  async frozenCases(runId: string): Promise<{ case_id: string; name: string; expectations: EvalExpectation[] }[]> {
    const [row] = await this.db
      .select({ snapshot: t.evalRuns.snapshot })
      .from(t.evalRuns)
      .where(eq(t.evalRuns.id, runId));
    return row?.snapshot.cases ?? [];
  }

  /** Page of runs (newest first, cursor = started_at|id) + finished runs for the trend. */
  async listRuns(
    workspaceId: string,
    agentId: string,
    opts: { since?: Date; cursor?: string },
  ): Promise<{ runs: RunRecord[]; nextCursor: string | null; trend: RunRecord[] }> {
    const ts = sql`date_trunc('milliseconds', ${t.evalRuns.startedAt})`;
    const base = [eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.agentId, agentId)];
    if (opts.since) base.push(gte(t.evalRuns.startedAt, opts.since));
    const conds = [...base];
    if (opts.cursor) {
      const [at, id] = opts.cursor.split('|');
      if (at && id && !Number.isNaN(Date.parse(at))) {
        conds.push(sql`(${ts}, ${t.evalRuns.id}) < (${at}::timestamptz, ${id}::uuid)`);
      }
    }
    const rows = await this.db
      .select(runCols)
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalRuns.agentId))
      .where(and(...conds))
      .orderBy(desc(ts), desc(t.evalRuns.id))
      .limit(EVAL_PAGE_SIZE + 1);
    const page = rows.slice(0, EVAL_PAGE_SIZE).map(toRun);
    const last = page[page.length - 1];
    const nextCursor =
      rows.length > EVAL_PAGE_SIZE && last ? `${last.startedAt.toISOString()}|${last.id}` : null;
    const trend = await this.db
      .select(runCols)
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalRuns.agentId))
      .where(and(...base, inArray(t.evalRuns.status, [...FINISHED])))
      .orderBy(asc(t.evalRuns.startedAt))
      .limit(200);
    return { runs: page, nextCursor, trend: trend.map(toRun) };
  }

  async dashboardData(workspaceId: string): Promise<{
    latest: Map<string, RunRecord>;
    sparkline: Map<string, RunRecord[]>;
    running: Map<string, string>;
    recent: RunRecord[];
  }> {
    const finished = await this.db
      .select(runCols)
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalRuns.agentId))
      .where(and(eq(t.evalRuns.workspaceId, workspaceId), inArray(t.evalRuns.status, [...FINISHED])))
      .orderBy(desc(t.evalRuns.startedAt))
      .limit(500);
    const latest = new Map<string, RunRecord>();
    const sparkline = new Map<string, RunRecord[]>();
    for (const r of finished.map(toRun)) {
      if (!latest.has(r.agentId)) latest.set(r.agentId, r);
      const list = sparkline.get(r.agentId) ?? [];
      if (list.length < SPARKLINE_RUNS) list.push(r);
      sparkline.set(r.agentId, list);
    }
    for (const [k, v] of sparkline) sparkline.set(k, v.reverse());
    const runningRows = await this.db
      .select({ id: t.evalRuns.id, agentId: t.evalRuns.agentId })
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.ownerKind, 'agent'),
          eq(t.evalRuns.status, 'running'),
        ),
      );
    const recent = await this.db
      .select(runCols)
      .from(t.evalRuns)
      .innerJoin(t.agents, eq(t.agents.id, t.evalRuns.agentId))
      .where(eq(t.evalRuns.workspaceId, workspaceId))
      .orderBy(desc(t.evalRuns.startedAt))
      .limit(EVAL_PAGE_SIZE);
    return {
      latest,
      sparkline,
      running: new Map(runningRows.flatMap((r) => (r.agentId ? [[r.agentId, r.id] as [string, string]] : []))),
      recent: recent.map(toRun),
    };
  }

  /** Cancel a run that is still running. Returns undefined when not found in the workspace. */
  async cancelIfRunning(
    workspaceId: string,
    id: string,
    at: Date,
  ): Promise<'cancelled' | 'not_running' | undefined> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({ status: 'cancelled', reason: 'cancelled_by_user', finishedAt: at })
      .where(
        and(
          eq(t.evalRuns.id, id),
          eq(t.evalRuns.workspaceId, workspaceId),
          eq(t.evalRuns.status, 'running'),
        ),
      )
      .returning({ id: t.evalRuns.id });
    if (rows.length > 0) return 'cancelled';
    const [exists] = await this.db
      .select({ id: t.evalRuns.id })
      .from(t.evalRuns)
      .where(and(eq(t.evalRuns.id, id), eq(t.evalRuns.workspaceId, workspaceId)));
    return exists ? 'not_running' : undefined;
  }

  /** Boot reaper: every `running` run left by a dead process becomes failed/interrupted. */
  async reapStaleRunning(at: Date): Promise<number> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({ status: 'failed', reason: 'interrupted', finishedAt: at })
      .where(eq(t.evalRuns.status, 'running'))
      .returning({ id: t.evalRuns.id });
    return rows.length;
  }

  // ---- EvalRunStore (executor port) ----------------------------------------

  async getRun(runId: string): Promise<FrozenRun | undefined> {
    const [row] = await this.db.select().from(t.evalRuns).where(eq(t.evalRuns.id, runId));
    if (!row) return undefined;
    return {
      id: row.id,
      status: row.status,
      provider: row.provider as FrozenRun['provider'],
      model: row.model,
      strategy: row.strategy,
      trials: row.trials,
      snapshot: row.snapshot,
    };
  }

  async isCancelled(runId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ status: t.evalRuns.status })
      .from(t.evalRuns)
      .where(eq(t.evalRuns.id, runId));
    return row?.status === 'cancelled';
  }

  async saveResult(runId: string, r: ResultRecord): Promise<void> {
    await this.db.insert(t.evalRunResults).values({
      runId,
      caseId: r.caseId,
      caseName: r.caseName,
      trial: r.trial,
      status: r.status,
      error: r.error,
      findings: r.findings,
      groundedCount: r.groundedCount,
      droppedCount: r.droppedCount,
      outcomes: r.outcomes,
      durationMs: r.durationMs,
      costUsd: r.costUsd,
    });
  }

  async setProgress(runId: string, completed: number): Promise<void> {
    await this.db
      .update(t.evalRuns)
      .set({ progressCompleted: completed })
      .where(eq(t.evalRuns.id, runId));
  }

  /** Terminal write; a cancelled run stays cancelled (only metrics and cost are filled in). */
  async finish(runId: string, rec: FinishRecord): Promise<void> {
    const allowed = rec.status === 'cancelled' ? ['running', 'cancelled'] : ['running'];
    await this.db
      .update(t.evalRuns)
      .set({
        ...(rec.status === 'cancelled' ? {} : { status: rec.status, finishedAt: rec.finishedAt }),
        reason: rec.reason,
        costUsd: rec.costUsd,
        costPartial: rec.costPartial,
        ...(rec.metrics
          ? {
              recall: rec.metrics.recall,
              precision: rec.metrics.precision,
              groundingPassRate: rec.metrics.grounding_pass_rate,
              casesPassed: rec.metrics.cases_passed,
              casesScored: rec.metrics.cases_scored,
              invalidCitations: rec.metrics.invalid_citations,
              unlabelledFindings: rec.metrics.unlabelled_findings,
            }
          : {}),
      })
      .where(
        and(
          eq(t.evalRuns.id, runId),
          inArray(t.evalRuns.status, allowed as ('running' | 'cancelled')[]),
        ),
      );
  }
}
