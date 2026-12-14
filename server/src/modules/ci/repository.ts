import { and, count, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { CiFailOn, CiRunStatus } from '@devdigest/shared';
import type { MemoryEntry } from './files.js';

/**
 * CI export data-access. Every read is workspace-scoped through a join to `agents`.
 *
 * `recordCompletedRun` is the one write to `agent_runs` (source='ci') outside
 * `modules/reviews`: this module owns the CI-ingest record, written in the same
 * transaction as its `ci_runs` row.
 */

export interface InstallationRecord {
  id: string;
  agentId: string;
  repo: string;
  manifestSlug: string | null;
  manifestName: string | null;
  installedAt: Date;
}

export interface InstallationWithAgent extends InstallationRecord {
  agentName: string;
  agentModel: string;
  ciFailOn: CiFailOn;
}

export interface LatestRunRecord {
  installationId: string;
  status: CiRunStatus;
  ranAt: Date | null;
  githubUrl: string | null;
}

export interface StoredRun {
  id: string;
  status: string | null;
}

export interface RunRecord {
  id: string;
  installationId: string | null;
  prNumber: number | null;
  ranAt: Date | null;
  status: string | null;
  findingsCount: number | null;
  costUsd: number | null;
  githubUrl: string | null;
  source: string | null;
  agentName: string | null;
  agentId: string | null;
  repo: string | null;
  durationMs: number | null;
  error: string | null;
}

export interface RunsFilter {
  repo?: string;
  agentId?: string;
  status?: CiRunStatus;
  page: number;
}

export interface CompletedRunInput {
  workspaceId: string;
  installationId: string;
  agentId: string;
  repo: string;
  model: string;
  githubRunId: number;
  prNumber: number | null;
  ranAt: Date | null;
  status: CiRunStatus;
  agentRunStatus: 'failed' | 'done';
  findingsCount: number | null;
  costUsd: number | null;
  durationMs: number | null;
  critical: number | null;
  warning: number | null;
  suggestion: number | null;
  githubUrl: string;
  error: string | null;
  blockers: number | null;
}

export interface RunningRunInput {
  installationId: string;
  githubRunId: number;
  prNumber: number | null;
  ranAt: Date | null;
  githubUrl: string;
}

const installationColumns = {
  id: t.ciInstallations.id,
  agentId: t.ciInstallations.agentId,
  repo: t.ciInstallations.repo,
  manifestSlug: t.ciInstallations.manifestSlug,
  manifestName: t.ciInstallations.manifestName,
  installedAt: t.ciInstallations.installedAt,
};

export class CiRepository {
  constructor(private db: Db) {}

  async findInstallation(
    workspaceId: string,
    agentId: string,
    repo: string,
  ): Promise<InstallationRecord | undefined> {
    const [row] = await this.db
      .select(installationColumns)
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.ciInstallations.agentId, t.agents.id))
      .where(
        and(
          eq(t.agents.workspaceId, workspaceId),
          eq(t.ciInstallations.agentId, agentId),
          eq(t.ciInstallations.repo, repo),
        ),
      );
    return row;
  }

  async findOtherAgentInstallation(
    workspaceId: string,
    repo: string,
    agentId: string,
  ): Promise<InstallationRecord | undefined> {
    const [row] = await this.db
      .select(installationColumns)
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.ciInstallations.agentId, t.agents.id))
      .where(
        and(
          eq(t.agents.workspaceId, workspaceId),
          eq(t.ciInstallations.repo, repo),
          ne(t.ciInstallations.agentId, agentId),
        ),
      )
      .limit(1);
    return row;
  }

  /** One row per (agent, repo); `installed_at` keeps its first value. */
  async upsertInstallation(input: {
    agentId: string;
    repo: string;
    manifestSlug: string;
    manifestName: string;
  }): Promise<InstallationRecord> {
    const [row] = await this.db
      .insert(t.ciInstallations)
      .values({
        agentId: input.agentId,
        repo: input.repo,
        targetType: 'gha',
        manifestSlug: input.manifestSlug,
        manifestName: input.manifestName,
      })
      .onConflictDoUpdate({
        target: [t.ciInstallations.agentId, t.ciInstallations.repo],
        set: { manifestSlug: input.manifestSlug, manifestName: input.manifestName },
      })
      .returning(installationColumns);
    return row!;
  }

  async listInstallationsForAgent(
    workspaceId: string,
    agentId: string,
  ): Promise<InstallationWithAgent[]> {
    return this.listInstallations(
      and(eq(t.agents.workspaceId, workspaceId), eq(t.ciInstallations.agentId, agentId)),
    );
  }

  async listInstallationsForWorkspace(workspaceId: string): Promise<InstallationWithAgent[]> {
    return this.listInstallations(eq(t.agents.workspaceId, workspaceId));
  }

  private async listInstallations(
    where: ReturnType<typeof and>,
  ): Promise<InstallationWithAgent[]> {
    return this.db
      .select({
        ...installationColumns,
        agentName: t.agents.name,
        agentModel: t.agents.model,
        ciFailOn: t.agents.ciFailOn,
      })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.ciInstallations.agentId, t.agents.id))
      .where(where)
      .orderBy(t.ciInstallations.installedAt, t.ciInstallations.id);
  }

  /** Newest run of each given installation. */
  async latestRuns(installationIds: string[]): Promise<LatestRunRecord[]> {
    if (installationIds.length === 0) return [];
    const rows = await this.db
      .selectDistinctOn([t.ciRuns.ciInstallationId], {
        installationId: t.ciRuns.ciInstallationId,
        status: t.ciRuns.status,
        ranAt: t.ciRuns.ranAt,
        githubUrl: t.ciRuns.githubUrl,
      })
      .from(t.ciRuns)
      .where(inArray(t.ciRuns.ciInstallationId, installationIds))
      .orderBy(t.ciRuns.ciInstallationId, sql`${t.ciRuns.ranAt} desc nulls last`, desc(t.ciRuns.id));
    return rows.map((r) => ({
      installationId: r.installationId!,
      status: (r.status ?? 'failed') as CiRunStatus,
      ranAt: r.ranAt,
      githubUrl: r.githubUrl,
    }));
  }

  /** Memory exported to the runner: workspace-global entries plus the chosen repo's. */
  async memoryForExport(
    workspaceId: string,
    repoId: string,
    repoFullName: string,
  ): Promise<MemoryEntry[]> {
    const rows = await this.db
      .select({ scope: t.memory.scope, kind: t.memory.kind, content: t.memory.content })
      .from(t.memory)
      .where(
        and(
          eq(t.memory.workspaceId, workspaceId),
          or(
            eq(t.memory.scope, 'global'),
            and(eq(t.memory.scope, 'repo'), eq(t.memory.repoId, repoId)),
          ),
        ),
      )
      .orderBy(t.memory.createdAt, t.memory.id);
    return rows.map((r) => ({
      scope: r.scope,
      kind: r.kind,
      content: r.content,
      repo: r.scope === 'repo' ? repoFullName : null,
    }));
  }

  async findRunByGithubId(installationId: string, githubRunId: number): Promise<StoredRun | undefined> {
    const [row] = await this.db
      .select({ id: t.ciRuns.id, status: t.ciRuns.status })
      .from(t.ciRuns)
      .where(
        and(eq(t.ciRuns.ciInstallationId, installationId), eq(t.ciRuns.githubRunId, githubRunId)),
      );
    return row;
  }

  /** Stores a still-running GitHub run. No agent_runs row until it completes. */
  async insertRunningRun(input: RunningRunInput): Promise<boolean> {
    const rows = await this.db
      .insert(t.ciRuns)
      .values({
        ciInstallationId: input.installationId,
        githubRunId: input.githubRunId,
        prNumber: input.prNumber,
        ranAt: input.ranAt,
        status: 'running',
        githubUrl: input.githubUrl,
        source: 'gha',
      })
      .onConflictDoNothing()
      .returning({ id: t.ciRuns.id });
    return rows.length > 0;
  }

  /**
   * Upserts the `ci_runs` row and, once, its `agent_runs` row (source='ci') in
   * ONE transaction. A concurrent refresh blocks on the upsert and then sees the
   * link already set, so no second agent run is created.
   */
  async recordCompletedRun(input: CompletedRunInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const values = {
        prNumber: input.prNumber,
        ranAt: input.ranAt,
        status: input.status,
        findingsCount: input.findingsCount,
        costUsd: input.costUsd,
        githubUrl: input.githubUrl,
        durationMs: input.durationMs,
        critical: input.critical,
        warning: input.warning,
        suggestion: input.suggestion,
        error: input.error,
      };
      const [run] = await tx
        .insert(t.ciRuns)
        .values({
          ...values,
          ciInstallationId: input.installationId,
          githubRunId: input.githubRunId,
          source: 'gha',
        })
        .onConflictDoUpdate({
          target: [t.ciRuns.ciInstallationId, t.ciRuns.githubRunId],
          set: values,
        })
        .returning({ id: t.ciRuns.id, agentRunId: t.ciRuns.agentRunId });
      if (!run || run.agentRunId) return;

      let prId: string | null = null;
      if (input.prNumber !== null) {
        const [pr] = await tx
          .select({ id: t.pullRequests.id })
          .from(t.pullRequests)
          .innerJoin(t.repos, eq(t.pullRequests.repoId, t.repos.id))
          .where(
            and(
              eq(t.repos.workspaceId, input.workspaceId),
              eq(t.repos.fullName, input.repo),
              eq(t.pullRequests.number, input.prNumber),
            ),
          );
        prId = pr?.id ?? null;
      }
      const [agentRun] = await tx
        .insert(t.agentRuns)
        .values({
          workspaceId: input.workspaceId,
          agentId: input.agentId,
          prId,
          ranAt: input.ranAt ?? undefined,
          provider: 'openrouter',
          model: input.model,
          durationMs: input.durationMs,
          costUsd: input.costUsd,
          status: input.agentRunStatus,
          error: input.agentRunStatus === 'failed' ? input.error : null,
          source: 'ci',
          findingsCount: input.findingsCount,
          blockers: input.blockers,
        })
        .returning({ id: t.agentRuns.id });
      await tx
        .update(t.ciRuns)
        .set({ agentRunId: agentRun!.id })
        .where(eq(t.ciRuns.id, run.id));
    });
  }

  async listRuns(
    workspaceId: string,
    filter: RunsFilter,
    pageSize: number,
  ): Promise<{ items: RunRecord[]; total: number }> {
    const where = and(
      eq(t.agents.workspaceId, workspaceId),
      filter.repo ? eq(t.ciInstallations.repo, filter.repo) : undefined,
      filter.agentId ? eq(t.ciInstallations.agentId, filter.agentId) : undefined,
      filter.status ? eq(t.ciRuns.status, filter.status) : undefined,
    );
    const base = () =>
      this.db
        .select({
          id: t.ciRuns.id,
          installationId: t.ciRuns.ciInstallationId,
          prNumber: t.ciRuns.prNumber,
          ranAt: t.ciRuns.ranAt,
          status: t.ciRuns.status,
          findingsCount: t.ciRuns.findingsCount,
          costUsd: t.ciRuns.costUsd,
          githubUrl: t.ciRuns.githubUrl,
          source: t.ciRuns.source,
          agentName: t.agents.name,
          agentId: t.ciInstallations.agentId,
          repo: t.ciInstallations.repo,
          durationMs: t.ciRuns.durationMs,
          error: t.ciRuns.error,
        })
        .from(t.ciRuns)
        .innerJoin(t.ciInstallations, eq(t.ciRuns.ciInstallationId, t.ciInstallations.id))
        .innerJoin(t.agents, eq(t.ciInstallations.agentId, t.agents.id))
        .where(where);
    const items = await base()
      .orderBy(sql`${t.ciRuns.ranAt} desc nulls last`, desc(t.ciRuns.id))
      .limit(pageSize)
      .offset((filter.page - 1) * pageSize);
    const [totalRow] = await this.db
      .select({ n: count() })
      .from(t.ciRuns)
      .innerJoin(t.ciInstallations, eq(t.ciRuns.ciInstallationId, t.ciInstallations.id))
      .innerJoin(t.agents, eq(t.ciInstallations.agentId, t.agents.id))
      .where(where);
    return { items, total: Number(totalRow?.n ?? 0) };
  }
}
