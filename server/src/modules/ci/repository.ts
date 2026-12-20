import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { CiInstallationOptions } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  CiStore,
  ClaimRunValues,
  RunListQuery,
  StoredCiRun,
  StoredInstallation,
  UpsertInstallationValues,
} from './ports.js';

const DEFAULT_OPTIONS: CiInstallationOptions = { post_as: 'github_review', triggers: ['opened', 'synchronize'] };

type InstallationRow = typeof t.ciInstallations.$inferSelect;
type RunRow = typeof t.ciRuns.$inferSelect;

function toInstallation(r: InstallationRow): StoredInstallation {
  const options = CiInstallationOptions.safeParse(r.options);
  return {
    id: r.id,
    agent_id: r.agentId,
    repo: r.repo,
    target_type: r.targetType,
    installed_at: r.installedAt,
    generator_version: r.generatorVersion,
    config_hash: r.configHash,
    pr_url: r.prUrl,
    state: r.state,
    options: options.success ? options.data : DEFAULT_OPTIONS,
    last_checked_at: r.lastCheckedAt,
  };
}

function toRun(r: RunRow): StoredCiRun {
  return {
    id: r.id,
    ci_installation_id: r.ciInstallationId,
    agent_id: r.agentId,
    repo: r.repo,
    pr_number: r.prNumber,
    head_sha: r.headSha,
    ran_at: r.ranAt,
    status: r.status,
    reason: r.reason,
    verdict: r.verdict,
    findings_count: r.findingsCount,
    critical: r.critical,
    warning: r.warning,
    suggestion: r.suggestion,
    cost_usd: r.costUsd,
    duration_ms: r.durationMs,
    github_url: r.githubUrl,
    source: r.source,
  };
}

/** Persistence of `ci_installations` and `ci_runs`; every query is scoped by workspace. */
export class CiRepository implements CiStore {
  constructor(private db: Db) {}

  async upsertInstallation(v: UpsertInstallationValues): Promise<StoredInstallation> {
    const set = {
      generatorVersion: v.generatorVersion,
      configHash: v.configHash,
      prUrl: v.prUrl,
      state: v.state,
      options: v.options,
      lastCheckedAt: v.checkedAt,
    };
    const [row] = await this.db
      .insert(t.ciInstallations)
      .values({ workspaceId: v.workspaceId, agentId: v.agentId, repo: v.repo, targetType: v.target, ...set })
      .onConflictDoUpdate({
        target: [t.ciInstallations.agentId, t.ciInstallations.repo, t.ciInstallations.targetType],
        set,
      })
      .returning();
    if (!row) throw new Error('upsertInstallation returned no row');
    return toInstallation(row);
  }

  async installationsForAgent(workspaceId: string, agentId: string): Promise<StoredInstallation[]> {
    const rows = await this.db
      .select()
      .from(t.ciInstallations)
      .where(and(eq(t.ciInstallations.workspaceId, workspaceId), eq(t.ciInstallations.agentId, agentId)))
      .orderBy(t.ciInstallations.installedAt);
    return rows.map(toInstallation);
  }

  async installationsForWorkspace(workspaceId: string): Promise<StoredInstallation[]> {
    const rows = await this.db
      .select()
      .from(t.ciInstallations)
      .where(eq(t.ciInstallations.workspaceId, workspaceId))
      .orderBy(t.ciInstallations.installedAt);
    return rows.map(toInstallation);
  }

  async installationForRepo(workspaceId: string, repo: string): Promise<{ agent_id: string } | undefined> {
    const [row] = await this.db
      .select({ agent_id: t.ciInstallations.agentId })
      .from(t.ciInstallations)
      .where(and(eq(t.ciInstallations.workspaceId, workspaceId), eq(t.ciInstallations.repo, repo)))
      .limit(1);
    return row;
  }

  async setInstallationState(id: string, state: StoredInstallation['state'], checkedAt: Date): Promise<void> {
    await this.db
      .update(t.ciInstallations)
      .set({ state, lastCheckedAt: checkedAt })
      .where(eq(t.ciInstallations.id, id));
  }

  async touchChecked(id: string, at: Date): Promise<void> {
    await this.db.update(t.ciInstallations).set({ lastCheckedAt: at }).where(eq(t.ciInstallations.id, id));
  }

  async claimRun(v: ClaimRunValues): Promise<string | null> {
    const f = v.fields;
    const [row] = await this.db
      .insert(t.ciRuns)
      .values({
        workspaceId: v.workspaceId,
        ciInstallationId: v.installationId,
        agentId: v.agentId,
        githubRunId: f.github_run_id,
        repo: v.repo,
        prNumber: f.pr_number,
        headSha: f.head_sha,
        ranAt: f.ran_at,
        status: f.status,
        reason: f.reason,
        verdict: f.verdict,
        findingsCount: f.findings_count,
        critical: f.critical,
        warning: f.warning,
        suggestion: f.suggestion,
        costUsd: f.cost_usd,
        durationMs: f.duration_ms,
        githubUrl: f.github_url,
        source: 'ci',
      })
      .onConflictDoNothing({ target: t.ciRuns.githubRunId })
      .returning({ id: t.ciRuns.id });
    return row?.id ?? null;
  }

  async linkRun(ciRunId: string, agentRunId: string): Promise<void> {
    await this.db.update(t.ciRuns).set({ agentRunId }).where(eq(t.ciRuns.id, ciRunId));
  }

  async releaseRun(ciRunId: string): Promise<void> {
    await this.db.delete(t.ciRuns).where(eq(t.ciRuns.id, ciRunId));
  }

  async knownGithubRunIds(githubRunIds: number[]): Promise<Set<number>> {
    if (githubRunIds.length === 0) return new Set();
    const rows = await this.db
      .select({ id: t.ciRuns.githubRunId })
      .from(t.ciRuns)
      .where(inArray(t.ciRuns.githubRunId, githubRunIds));
    return new Set(rows.map((r) => r.id));
  }

  async latestRunByInstallation(
    workspaceId: string,
    installationIds: string[],
  ): Promise<Map<string, { ran_at: string | null; status: string | null }>> {
    const out = new Map<string, { ran_at: string | null; status: string | null }>();
    if (installationIds.length === 0) return out;
    const rows = await this.db
      .select({ id: t.ciRuns.ciInstallationId, ranAt: t.ciRuns.ranAt, status: t.ciRuns.status })
      .from(t.ciRuns)
      .where(and(eq(t.ciRuns.workspaceId, workspaceId), inArray(t.ciRuns.ciInstallationId, installationIds)))
      .orderBy(desc(t.ciRuns.ranAt));
    for (const r of rows) {
      if (r.id && !out.has(r.id)) out.set(r.id, { ran_at: r.ranAt ? r.ranAt.toISOString() : null, status: r.status });
    }
    return out;
  }

  async listRuns(workspaceId: string, q: RunListQuery): Promise<StoredCiRun[]> {
    const conds = [eq(t.ciRuns.workspaceId, workspaceId), gte(t.ciRuns.ranAt, q.since)];
    if (q.agentId) conds.push(eq(t.ciRuns.agentId, q.agentId));
    if (q.repo) conds.push(eq(t.ciRuns.repo, q.repo));
    if (q.status) conds.push(eq(t.ciRuns.status, q.status));
    const rows = await this.db
      .select()
      .from(t.ciRuns)
      .where(and(...conds))
      .orderBy(desc(t.ciRuns.ranAt))
      .limit(q.limit);
    return rows.map(toRun);
  }
}
