import { CiRunReason, Verdict } from '@devdigest/shared';
import type { CiRefreshReport, CiRun, CiRunList, CiRunsQuery } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import {
  ARTIFACT_FILE,
  ARTIFACT_MAX_BYTES,
  ARTIFACT_NAME,
  ARTIFACT_ZIP_MAX_BYTES,
  CI_BRANCH,
  RUNS_LIST_LIMIT,
  RUNS_PER_INSTALLATION,
  WORKFLOW_FILE,
  WORKFLOW_PATH,
  WORKFLOW_READ_MAX_BYTES,
} from './constants.js';
import { ciRunFields, ingestDecision, installationState, shouldSkipRefresh } from './domain.js';
import type { WorkflowRunMeta } from './domain.js';
import type {
  CiActions,
  CiAgents,
  CiGitHub,
  CiPulls,
  CiRepos,
  CiStore,
  Clock,
  ExternalRunWriter,
  StoredCiRun,
  StoredInstallation,
} from './ports.js';

export interface CiIngestDeps {
  store: CiStore;
  repos: CiRepos;
  agents: CiAgents;
  pulls: CiPulls;
  runs: ExternalRunWriter;
  github: () => Promise<CiGitHub>;
  actions: () => Promise<CiActions>;
  clock: Clock;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function splitFullName(fullName: string): { owner: string; name: string } {
  const [owner = '', name = ''] = fullName.split('/');
  return { owner, name };
}

/** Pulls finished GitHub Actions runs into `ci_runs` and `agent_runs`, and lists them. */
export class CiIngestService {
  constructor(private deps: CiIngestDeps) {}

  async refresh(ws: string, opts: { manual: boolean }): Promise<CiRefreshReport> {
    const installs = await this.deps.store.installationsForWorkspace(ws);
    const report: CiRefreshReport = { checked: 0, skipped: 0, ingested: 0, errors: [] };
    for (const inst of installs) {
      const now = this.deps.clock();
      if (shouldSkipRefresh(inst.last_checked_at, now, opts.manual)) {
        report.skipped++;
        continue;
      }
      report.checked++;
      try {
        const result = await this.refreshOne(ws, inst, now);
        report.ingested += result.ingested;
        if (result.error) report.errors.push({ installation_id: inst.id, repo: inst.repo, message: result.error });
      } catch (err) {
        report.errors.push({
          installation_id: inst.id,
          repo: inst.repo,
          message: err instanceof Error ? err.message : 'Refresh failed',
        });
        await this.deps.store.touchChecked(inst.id, now).catch(() => undefined);
      }
    }
    return report;
  }

  async listRuns(ws: string, q: CiRunsQuery): Promise<CiRunList> {
    if (q.agent_id && !(await this.deps.agents.getById(ws, q.agent_id))) throw new NotFoundError('Agent not found');
    const since = new Date(this.deps.clock().getTime() - q.period_days * DAY_MS);
    const rows = await this.deps.store.listRuns(ws, {
      since,
      agentId: q.agent_id,
      repo: q.repo,
      status: q.status,
      limit: RUNS_LIST_LIMIT + 1,
    });
    const truncated = rows.length > RUNS_LIST_LIMIT;
    const kept = rows.slice(0, RUNS_LIST_LIMIT);
    const names = new Map((await this.deps.agents.list(ws)).map((a) => [a.id, a.name]));
    const prs = await this.prLookup(ws, kept);
    return { runs: kept.map((r) => this.toRun(r, names, prs)), truncated };
  }

  // ------------------------------------------------------------ internals

  private async refreshOne(
    ws: string,
    inst: StoredInstallation,
    now: Date,
  ): Promise<{ ingested: number; error: string | null }> {
    const ref = splitFullName(inst.repo);
    if (inst.state !== 'active') await this.checkState(ws, inst, ref, now);
    else await this.deps.store.touchChecked(inst.id, now);

    const actions = await this.deps.actions();
    const runs = await actions.listCompletedWorkflowRuns(ref, WORKFLOW_FILE, RUNS_PER_INSTALLATION);
    const known = await this.deps.store.knownGithubRunIds(runs.map((r) => r.id));
    let ingested = 0;
    let error: string | null = null;
    for (const run of runs) {
      if (known.has(run.id)) continue;
      try {
        if (await this.ingestRun(ws, inst, ref, actions, run)) ingested++;
      } catch (err) {
        error ??= err instanceof Error ? err.message : 'Ingest failed';
      }
    }
    return { ingested, error };
  }

  /** Not yet active: is the workflow on the default branch, or is the PR still open? */
  private async checkState(
    ws: string,
    inst: StoredInstallation,
    ref: { owner: string; name: string },
    now: Date,
  ): Promise<void> {
    const repo = await this.deps.repos.findByFullName(ws, inst.repo);
    if (!repo) throw new NotFoundError('Repository is not imported');
    const github = await this.deps.github();
    const onDefault =
      (await github.getFileContent(ref, WORKFLOW_PATH, repo.default_branch, WORKFLOW_READ_MAX_BYTES)) !== null;
    const prOpen = onDefault ? false : (await github.findOpenPr(ref, CI_BRANCH)) !== null;
    await this.deps.store.setInstallationState(
      inst.id,
      installationState({ workflowOnDefault: onDefault, prOpen }),
      now,
    );
  }

  /** Claim the run, record its `agent_runs` row, link them. False when nothing was stored. */
  private async ingestRun(
    ws: string,
    inst: StoredInstallation,
    ref: { owner: string; name: string },
    actions: CiActions,
    run: WorkflowRunMeta,
  ): Promise<boolean> {
    if (run.conclusion === 'skipped') return false;
    // A forged or fork run must never reach the artifact download: only a
    // pull_request run of the installation's own repo with a known PR counts.
    if (run.pr_number === null) return false;
    if (run.head_repo?.toLowerCase() !== inst.repo.toLowerCase()) return false;
    if (run.event !== null && run.event !== 'pull_request') return false;
    let artifactText: string | null = null;
    let artifactTooLarge = false;
    const artifact = await actions.findRunArtifact(ref, run.id, ARTIFACT_NAME);
    if (artifact && !artifact.expired) {
      if (artifact.size_bytes > ARTIFACT_ZIP_MAX_BYTES) {
        artifactTooLarge = true;
      } else {
        const file = await actions.downloadArtifactFile(ref, artifact.id, ARTIFACT_FILE, ARTIFACT_MAX_BYTES);
        if (file && 'tooLarge' in file) artifactTooLarge = true;
        else if (file) artifactText = file.text;
      }
    }
    const decision = ingestDecision({ conclusion: run.conclusion, artifactText, artifactTooLarge });
    if (decision.kind === 'ignore') return false;

    const fields = ciRunFields(run, decision);
    const ciRunId = await this.deps.store.claimRun({
      workspaceId: ws,
      installationId: inst.id,
      agentId: inst.agent_id,
      repo: inst.repo,
      fields,
    });
    if (!ciRunId) return false;
    try {
      const agentRun = await this.deps.runs.insertExternalRun({
        workspaceId: ws,
        agentId: inst.agent_id,
        ranAt: fields.ran_at,
        durationMs: fields.duration_ms,
        costUsd: fields.cost_usd,
        findingsCount: fields.findings_count,
        blockers: decision.kind === 'ok' ? decision.artifact.blockers : null,
        status: decision.kind === 'ok' ? 'done' : 'failed',
        error: decision.kind === 'failed' ? decision.reason : null,
      });
      await this.deps.store.linkRun(ciRunId, agentRun.id);
    } catch (err) {
      await this.deps.store.releaseRun(ciRunId);
      throw err;
    }
    return true;
  }

  /** `repo → number → title` and `repo → id` for the repositories present in `rows`. */
  private async prLookup(
    ws: string,
    rows: StoredCiRun[],
  ): Promise<Map<string, { repoId: string; titles: Map<number, string> }>> {
    const out = new Map<string, { repoId: string; titles: Map<number, string> }>();
    const names = [...new Set(rows.flatMap((r) => (r.repo ? [r.repo] : [])))];
    for (const name of names) {
      const repo = await this.deps.repos.findByFullName(ws, name);
      if (!repo) continue;
      const pulls = await this.deps.pulls.listForRepo(repo.id);
      out.set(name, { repoId: repo.id, titles: new Map(pulls.map((p) => [p.number, p.title])) });
    }
    return out;
  }

  private toRun(
    r: StoredCiRun,
    names: Map<string, string>,
    prs: Map<string, { repoId: string; titles: Map<number, string> }>,
  ): CiRun {
    const known = r.repo ? prs.get(r.repo) : undefined;
    const verdict = Verdict.safeParse(r.verdict);
    const reason = CiRunReason.safeParse(r.reason);
    return {
      id: r.id,
      ci_installation_id: r.ci_installation_id,
      pr_number: r.pr_number,
      ran_at: r.ran_at ? r.ran_at.toISOString() : null,
      status: r.status,
      findings_count: r.findings_count,
      cost_usd: r.cost_usd,
      github_url: r.github_url,
      source: r.source,
      agent: r.agent_id ? (names.get(r.agent_id) ?? null) : null,
      duration_s: r.duration_ms === null ? null : r.duration_ms / 1000,
      repo: r.repo,
      repo_id: known?.repoId ?? null,
      pr_title: r.pr_number === null ? null : (known?.titles.get(r.pr_number) ?? null),
      agent_id: r.agent_id,
      verdict: verdict.success ? verdict.data : null,
      critical: r.critical,
      warning: r.warning,
      suggestion: r.suggestion,
      reason: reason.success ? reason.data : null,
      head_sha: r.head_sha,
      duration_ms: r.duration_ms,
    };
  }
}
