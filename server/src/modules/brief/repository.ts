import { randomUUID } from 'node:crypto';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { PrRiskBrief } from '@devdigest/shared';
import type { DbExecutor } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { QUEUED_LEASE_SECONDS, RUNNING_LEASE_SECONDS } from './constants.js';
import type { BriefStore } from './ports.js';
import type {
  BriefFileRow,
  BriefPrRow,
  BriefRow,
  FinishInput,
  FindingRow,
  FindingStatusRow,
  StoredIntentView,
} from './types.js';

/**
 * Brief data access. Owns `pr_brief`; reads pull requests, files, intent and
 * findings. Every lifecycle write is ONE conditional statement keyed by
 * (`pr_id`, `generation_id`, expected status) plus the live-lease predicate on
 * the DB clock (`now()`): no SELECT before a write, no application clock
 * compared to a DB timestamp (D4, AC-30). The brief group (`json`, `generated_at`,
 * ...) is only ever written by `finish`, by the D5 rule.
 */

const pb = t.prBrief;
const seconds = (n: number): SQL => sql`(${n} * interval '1 second')`;

const queuedLive = sql`(${pb.status} = 'queued' AND ${pb.requestedAt} > now() - ${seconds(QUEUED_LEASE_SECONDS)})`;
const runningLive = sql`(${pb.status} = 'running' AND coalesce(${pb.startedAt}, ${pb.requestedAt}) > now() - ${seconds(RUNNING_LEASE_SECONDS)})`;
/** AC-28/AC-29: the generation currently in the row holds a live lease (DB clock). */
const leaseActive = sql`(${queuedLive} OR ${runningLive})`;

/** D5: new brief-group value only when `writeBrief` holds, else the stored one. */
const briefCase = (writeBrief: SQL, next: SQL, current: SQL): SQL =>
  sql`CASE WHEN ${writeBrief} THEN ${next} ELSE ${current} END`;

interface FindingsQueryRow extends Record<string, unknown> {
  id: string | null;
  file: string | null;
  start_line: number | null;
  end_line: number | null;
  severity: string | null;
  title: string | null;
  status: string | null;
}

export class BriefRepository implements BriefStore {
  constructor(private readonly db: DbExecutor) {}

  private prColumns() {
    const p = t.pullRequests;
    return {
      id: p.id,
      workspaceId: p.workspaceId,
      repoId: p.repoId,
      number: p.number,
      title: p.title,
      author: p.author,
      body: p.body,
      branch: p.branch,
      base: p.base,
      headSha: p.headSha,
      filesHeadSha: p.filesHeadSha,
      additions: p.additions,
      deletions: p.deletions,
      filesCount: p.filesCount,
    };
  }

  /** Workspace scoped (AC-38). */
  async getPr(workspaceId: string, prId: string): Promise<BriefPrRow | undefined> {
    const [row] = await this.db
      .select(this.prColumns())
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.id, prId), eq(t.pullRequests.workspaceId, workspaceId)));
    return row;
  }

  /** Job payload carries only ids; the id is the scope. */
  async getPrForJob(prId: string): Promise<BriefPrRow | undefined> {
    const [row] = await this.db.select(this.prColumns()).from(t.pullRequests).where(eq(t.pullRequests.id, prId));
    return row;
  }

  async getPrFiles(prId: string): Promise<BriefFileRow[]> {
    return this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
        patch: t.prFiles.patch,
      })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
  }

  async getStoredIntent(prId: string): Promise<StoredIntentView | null> {
    const [row] = await this.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
    if (!row) return null;
    const issueTitles = (row.sources ?? []).flatMap((s) =>
      s.kind === 'issue' && s.status === 'used' && typeof s.title === 'string' ? [s.title] : [],
    );
    return {
      intent: row.intent,
      in_scope: row.inScope,
      out_of_scope: row.outOfScope,
      head_sha: row.headSha,
      generated_at: row.generatedAt ? row.generatedAt.toISOString() : null,
      issueTitles,
    };
  }

  /**
   * One statement (one snapshot). Latest review per agent (`kind = 'review'`,
   * `created_at DESC, id DESC`, chosen BEFORE the SHA filter), then only those
   * whose `head_sha` equals `filesHeadSha` (NULL never matches).
   */
  async getFindingsForHead(
    workspaceId: string,
    prId: string,
    filesHeadSha: string | null,
  ): Promise<{ reviewForHead: boolean; open: FindingRow[]; statuses: FindingStatusRow[] }> {
    if (filesHeadSha == null) return { reviewForHead: false, open: [], statuses: [] };
    const rows = (await this.db.execute(sql`
      WITH latest AS (
        SELECT DISTINCT ON (r.agent_id) r.id, r.head_sha
        FROM reviews r
        WHERE r.pr_id = ${prId} AND r.workspace_id = ${workspaceId} AND r.kind = 'review'
        ORDER BY r.agent_id, r.created_at DESC, r.id DESC
      ),
      cur AS (SELECT id FROM latest WHERE head_sha = ${filesHeadSha})
      SELECT f.id, f.file, f.start_line, f.end_line, f.severity, f.title,
        CASE WHEN f.accepted_at IS NOT NULL THEN 'accepted'
             WHEN f.dismissed_at IS NOT NULL THEN 'dismissed'
             ELSE 'open' END AS status
      FROM cur
      LEFT JOIN findings f ON f.review_id = cur.id
      ORDER BY f.file, f.start_line, f.id
    `)) as unknown as FindingsQueryRow[];

    const found = rows.flatMap((r) =>
      r.id == null
        ? []
        : [
            {
              id: r.id,
              file: r.file as string,
              startLine: Number(r.start_line),
              endLine: Number(r.end_line),
              severity: r.severity as string,
              title: r.title as string,
              status: r.status as string,
            },
          ],
    );
    return {
      reviewForHead: rows.length > 0,
      open: found.filter((f) => f.status === 'open'),
      statuses: found.map((f) => ({ id: f.id, status: f.status })),
    };
  }

  /** The row plus the DB clock and the lease predicate read in the same statement. */
  async readRow(prId: string): Promise<BriefRow | undefined> {
    const [row] = await this.db
      .select({
        prId: pb.prId,
        json: pb.json,
        briefHeadSha: pb.briefHeadSha,
        generatedAt: pb.generatedAt,
        provider: pb.provider,
        model: pb.model,
        tokensIn: pb.tokensIn,
        tokensOut: pb.tokensOut,
        costUsd: pb.costUsd,
        inputFingerprint: pb.inputFingerprint,
        schemaVersion: pb.schemaVersion,
        generationId: pb.generationId,
        status: pb.status,
        requestedAt: pb.requestedAt,
        startedAt: pb.startedAt,
        finishedAt: pb.finishedAt,
        error: pb.error,
        attemptProvider: pb.attemptProvider,
        attemptModel: pb.attemptModel,
        attemptTokensIn: pb.attemptTokensIn,
        attemptTokensOut: pb.attemptTokensOut,
        leaseActive: sql<boolean>`coalesce(${leaseActive}, false)`.mapWith(Boolean),
        // decoded like a timestamptz column, so it is a Date like the others
        dbNow: sql<Date>`now()`.mapWith(pb.generatedAt),
      })
      .from(pb)
      .where(eq(pb.prId, prId));
    if (!row) return undefined;
    const { json, ...rest } = row;
    // AC-27: json is only trusted when the row carries a schema version.
    const parsed = row.schemaVersion != null ? PrRiskBrief.safeParse(json) : null;
    return { ...rest, brief: parsed?.success ? parsed.data : null } as BriefRow;
  }

  /**
   * ONE `INSERT .. ON CONFLICT (pr_id) DO UPDATE .. WHERE NOT leaseActive`
   * (AC-28). Only the attempt group is in the SET list. No row = not claimed.
   */
  async claim(prId: string): Promise<{ generationId: string } | null> {
    const generationId = randomUUID();
    const [row] = await this.db
      .insert(pb)
      .values({ prId, generationId, status: 'queued', requestedAt: sql`now()` })
      .onConflictDoUpdate({
        target: pb.prId,
        set: {
          generationId,
          status: 'queued',
          requestedAt: sql`now()`,
          startedAt: null,
          finishedAt: null,
          error: null,
          attemptProvider: null,
          attemptModel: null,
          attemptTokensIn: null,
          attemptTokensOut: null,
        },
        setWhere: sql`NOT coalesce(${leaseActive}, false)`,
      })
      .returning({ generationId: pb.generationId });
    return row?.generationId ? { generationId: row.generationId } : null;
  }

  /** `queued -> running` while the queued lease is live (AC-30); `false` when superseded or expired. */
  async markRunning(prId: string, generationId: string): Promise<boolean> {
    const rows = await this.db
      .update(pb)
      .set({ status: 'running', startedAt: sql`now()` })
      .where(and(eq(pb.prId, prId), eq(pb.generationId, generationId), eq(pb.status, 'queued'), queuedLive))
      .returning({ prId: pb.prId });
    return rows.length > 0;
  }

  /** One read for the AC-30 ownership/revision check. */
  async checkOwnership(
    prId: string,
    generationId: string,
  ): Promise<{ owned: boolean; headSha: string | null; filesHeadSha: string | null }> {
    const [row] = await this.db
      .select({
        headSha: t.pullRequests.headSha,
        filesHeadSha: t.pullRequests.filesHeadSha,
        owned: sql<boolean>`coalesce(
          ${pb.generationId} = ${generationId}::uuid AND ${pb.status} IN ('queued', 'running') AND ${leaseActive},
          false)`.mapWith(Boolean),
      })
      .from(t.pullRequests)
      .leftJoin(pb, eq(pb.prId, t.pullRequests.id))
      .where(eq(t.pullRequests.id, prId));
    if (!row) return { owned: false, headSha: null, filesHeadSha: null };
    return { owned: row.owned, headSha: row.headSha, filesHeadSha: row.filesHeadSha };
  }

  async readHeadSha(prId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ headSha: t.pullRequests.headSha })
      .from(t.pullRequests)
      .where(eq(t.pullRequests.id, prId));
    return row?.headSha ?? null;
  }

  /**
   * `running -> succeeded|failed` while the running lease is live (AC-30). The
   * attempt group is always written; the brief group per D5 (AC-32) inside the
   * same statement; `brief: null` leaves it out entirely.
   */
  async finish(prId: string, generationId: string, input: FinishInput): Promise<boolean> {
    const attempt = {
      status: input.status,
      error: input.error,
      finishedAt: sql`now()`,
      attemptProvider: input.provider,
      attemptModel: input.model,
      attemptTokensIn: input.tokensIn,
      attemptTokensOut: input.tokensOut,
    };
    let brief = {};
    if (input.brief) {
      const llmOk = input.brief.coverage.llm === 'ok';
      const writeBrief = sql`(${llmOk}::boolean OR ${pb.json} IS NULL OR ${pb.schemaVersion} IS NULL OR ${pb.json}->'coverage'->>'llm' = 'failed')`;
      brief = {
        json: briefCase(writeBrief, sql`${JSON.stringify(input.brief)}::jsonb`, sql`${pb.json}`),
        briefHeadSha: briefCase(writeBrief, sql`${input.briefHeadSha}::text`, sql`${pb.briefHeadSha}`),
        generatedAt: briefCase(writeBrief, sql`${input.generatedAt}::timestamptz`, sql`${pb.generatedAt}`),
        provider: briefCase(writeBrief, sql`${input.provider}::text`, sql`${pb.provider}`),
        model: briefCase(writeBrief, sql`${input.model}::text`, sql`${pb.model}`),
        tokensIn: briefCase(writeBrief, sql`${input.tokensIn}::integer`, sql`${pb.tokensIn}`),
        tokensOut: briefCase(writeBrief, sql`${input.tokensOut}::integer`, sql`${pb.tokensOut}`),
        costUsd: briefCase(writeBrief, sql`${input.costUsd}::double precision`, sql`${pb.costUsd}`),
        inputFingerprint: briefCase(writeBrief, sql`${input.inputFingerprint}::text`, sql`${pb.inputFingerprint}`),
        schemaVersion: briefCase(writeBrief, sql`${input.brief.schema_version}::integer`, sql`${pb.schemaVersion}`),
      };
    }
    const rows = await this.db
      .update(pb)
      .set({ ...attempt, ...brief })
      .where(and(eq(pb.prId, prId), eq(pb.generationId, generationId), eq(pb.status, 'running'), runningLive))
      .returning({ prId: pb.prId });
    return rows.length > 0;
  }

  /** `queued -> failed`/`enqueue_failed` after an enqueue failure; `false` when superseded. */
  async failQueued(prId: string, generationId: string): Promise<boolean> {
    const rows = await this.db
      .update(pb)
      .set({ status: 'failed', error: 'enqueue_failed', finishedAt: sql`now()` })
      .where(and(eq(pb.prId, prId), eq(pb.generationId, generationId), eq(pb.status, 'queued')))
      .returning({ prId: pb.prId });
    return rows.length > 0;
  }

  /** Boot reaper: one API instance per DB, so every queued/running row is orphaned at boot. */
  async reapInterrupted(): Promise<number> {
    const rows = await this.db
      .update(pb)
      .set({ status: 'failed', error: 'interrupted', finishedAt: sql`now()` })
      .where(sql`${pb.status} IN ('queued', 'running')`)
      .returning({ prId: pb.prId });
    return rows.length;
  }
}
