import type {
  CiAgentOverview,
  CiExport,
  CiFailOn,
  CiInstallInput,
  CiPreview,
  CiPreviewInput,
  CiRefreshResult,
  CiRunStatus,
  CiRunsPage,
  CiRunsQuery,
  CiUpdateResult,
  CiFile,
  GitHubActionsClient,
  GitHubClient,
  RepoRef,
  RunnerBundleSource,
} from '@devdigest/shared';
import { NotFoundError, ConfigError } from '../../platform/errors.js';
import {
  ARTIFACT_FILE,
  ARTIFACT_MAX_BYTES,
  ARTIFACT_NAME,
  CI_BRANCH,
  MAX_NEW_RUNS_PER_REPO,
  PR_TITLE,
  RUNS_PAGE_SIZE,
  WORKFLOW_FILE,
} from './constants.js';
import {
  agentDisabled,
  errorMessage,
  githubTokenMissing,
  noInstallations,
  repoHasOtherAgent,
  runnerBundleMissing,
  toCiGithubError,
  unsupportedProvider,
} from './errors.js';
import { buildCiFiles, renderMemoryJsonl, replaceWorkflow, uniqueSkillSlugs, withoutWorkflow } from './files.js';
import { blockersFromCounts, mapRunStatus, parseArtifact, shouldSkipRun, toAgentRunStatus } from './ingest.js';
import { buildManifest, renderManifestYaml, slugify } from './manifest.js';
import type { CiRepository, InstallationRecord, InstallationWithAgent } from './repository.js';
import { renderWorkflow } from './workflow.js';

/** The agent fields this module reads (structural; satisfied by the agents row). */
export interface CiAgent {
  id: string;
  name: string;
  provider: 'openai' | 'anthropic' | 'openrouter';
  model: string;
  systemPrompt: string;
  strategy: 'auto' | 'single-pass' | 'map-reduce';
  ciFailOn: CiFailOn;
  enabled: boolean;
}

export interface CiRepoRow {
  id: string;
  fullName: string;
  owner: string;
  name: string;
  defaultBranch: string;
}

export interface CiServiceDeps {
  repository: Pick<
    CiRepository,
    | 'findInstallation'
    | 'findOtherAgentInstallation'
    | 'upsertInstallation'
    | 'listInstallationsForAgent'
    | 'listInstallationsForWorkspace'
    | 'latestRuns'
    | 'memoryForExport'
    | 'findRunByGithubId'
    | 'insertRunningRun'
    | 'recordCompletedRun'
    | 'listRuns'
  >;
  agents: {
    getById(workspaceId: string, id: string): Promise<CiAgent | undefined>;
    linkedSkills(
      agentId: string,
    ): Promise<{ skill: { name: string; body: string; enabled: boolean } }[]>;
  };
  repos: { findByFullName(workspaceId: string, fullName: string): Promise<CiRepoRow | undefined> };
  github: () => Promise<GitHubClient>;
  githubActions: () => Promise<GitHubActionsClient>;
  runnerBundle: RunnerBundleSource;
  log: { info(obj: object, msg?: string): void; warn(obj: object, msg?: string): void };
}

const toRef = (fullName: string): RepoRef => {
  const [owner = '', name = ''] = fullName.split('/');
  return { owner, name };
};

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export class CiService {
  constructor(private deps: CiServiceDeps) {}

  // ---------------------------------------------------------------- export

  async preview(workspaceId: string, agentId: string, input: CiPreviewInput): Promise<CiPreview> {
    const { agent, repoRow } = await this.guard(workspaceId, agentId, input.repo);
    const { files } = await this.buildFiles(workspaceId, agent, repoRow, input);
    return { files };
  }

  async install(workspaceId: string, agentId: string, input: CiInstallInput): Promise<CiExport> {
    const { agent, repoRow } = await this.guard(workspaceId, agentId, input.repo);
    const built = await this.buildFiles(workspaceId, agent, repoRow, input);
    const files = input.workflow ? replaceWorkflow(built.files, input.workflow) : built.files;

    let prUrl: string | null = null;
    if (input.action === 'open_pr') {
      prUrl = await this.publish(repoRow, files, agent.name).catch((err: unknown) => {
        throw toCiGithubError(err, repoRow.fullName);
      });
    }
    // Recorded only after the commit / PR succeeded, so a failed install can be retried.
    const installation = await this.deps.repository.upsertInstallation({
      agentId: agent.id,
      repo: repoRow.fullName,
      manifestSlug: built.manifestSlug,
      manifestName: agent.name,
    });
    return {
      installation: {
        id: installation.id,
        agent_id: installation.agentId,
        repo: installation.repo,
        target_type: 'gha',
        installed_at: installation.installedAt.toISOString(),
      },
      files,
      pr_url: prUrl,
    };
  }

  async overview(workspaceId: string, agentId: string): Promise<CiAgentOverview> {
    await this.requireAgent(workspaceId, agentId);
    const installs = await this.deps.repository.listInstallationsForAgent(workspaceId, agentId);
    const latest = await this.deps.repository.latestRuns(installs.map((i) => i.id));
    const byInstall = new Map(latest.map((l) => [l.installationId, l]));
    return {
      installations: installs.map((i) => {
        const run = byInstall.get(i.id);
        return {
          id: i.id,
          agent_id: i.agentId,
          repo: i.repo,
          target_type: 'gha' as const,
          installed_at: i.installedAt.toISOString(),
          latest_run: run
            ? { status: run.status, ran_at: iso(run.ranAt), github_url: run.githubUrl }
            : null,
        };
      }),
    };
  }

  /** Regenerates everything except the workflow for every installation of the agent. */
  async update(workspaceId: string, agentId: string): Promise<CiUpdateResult> {
    const agent = await this.requireAgent(workspaceId, agentId);
    this.assertExportable(agent);
    const installs = await this.deps.repository.listInstallationsForAgent(workspaceId, agentId);
    if (installs.length === 0) throw noInstallations();
    const bundle = await this.readBundle();

    const results: CiUpdateResult['results'] = [];
    for (const inst of installs) {
      try {
        const repoRow = await this.deps.repos.findByFullName(workspaceId, inst.repo);
        if (!repoRow) throw new NotFoundError(`Repository ${inst.repo} is no longer connected`);
        const built = await this.buildFilesWith(workspaceId, agent, repoRow, inst, bundle, {
          triggers: ['opened'],
          post_as: 'github_review',
        });
        const prUrl = await this.publish(repoRow, withoutWorkflow(built.files), agent.name);
        await this.deps.repository.upsertInstallation({
          agentId: agent.id,
          repo: inst.repo,
          manifestSlug: built.manifestSlug,
          manifestName: agent.name,
        });
        results.push({ installation_id: inst.id, repo: inst.repo, pr_url: prUrl, error: null });
      } catch (err) {
        this.deps.log.warn({ repo: inst.repo }, 'ci update failed for repository');
        results.push({
          installation_id: inst.id,
          repo: inst.repo,
          pr_url: null,
          error: errorMessage(err, inst.repo),
        });
      }
    }
    return { results };
  }

  // ---------------------------------------------------------------- runs

  async refresh(workspaceId: string): Promise<CiRefreshResult> {
    let actions: GitHubActionsClient;
    try {
      actions = await this.deps.githubActions();
    } catch (err) {
      if (err instanceof ConfigError) throw githubTokenMissing();
      throw err;
    }
    const installs = await this.deps.repository.listInstallationsForWorkspace(workspaceId);
    const out: CiRefreshResult = { ingested: 0, updated: 0, errors: [] };
    for (const inst of installs) {
      try {
        const counts = await this.refreshInstallation(workspaceId, actions, inst);
        out.ingested += counts.ingested;
        out.updated += counts.updated;
      } catch (err) {
        this.deps.log.warn({ repo: inst.repo }, 'ci runs refresh failed for repository');
        out.errors.push({ repo: inst.repo, error: errorMessage(err, inst.repo) });
      }
    }
    this.deps.log.info(
      { ingested: out.ingested, updated: out.updated, failed: out.errors.length },
      'ci runs refreshed',
    );
    return out;
  }

  async listRuns(workspaceId: string, query: CiRunsQuery): Promise<CiRunsPage> {
    const { items, total } = await this.deps.repository.listRuns(
      workspaceId,
      { repo: query.repo, agentId: query.agent_id, status: query.status, page: query.page },
      RUNS_PAGE_SIZE,
    );
    return {
      items: items.map((r) => ({
        id: r.id,
        ci_installation_id: r.installationId,
        pr_number: r.prNumber,
        ran_at: iso(r.ranAt),
        status: r.status,
        findings_count: r.findingsCount,
        cost_usd: r.costUsd,
        github_url: r.githubUrl,
        source: r.source,
        agent: r.agentName,
        duration_s: r.durationMs === null ? null : r.durationMs / 1000,
        repo: r.repo,
        agent_id: r.agentId,
        error: r.error,
      })),
      total,
      page: query.page,
      page_size: RUNS_PAGE_SIZE,
    };
  }

  // ---------------------------------------------------------------- internals

  private async refreshInstallation(
    workspaceId: string,
    actions: GitHubActionsClient,
    inst: InstallationWithAgent,
  ): Promise<{ ingested: number; updated: number }> {
    const ref = toRef(inst.repo);
    const runs = await actions.listWorkflowRuns(ref, WORKFLOW_FILE, { perPage: 100 });
    let ingested = 0;
    let updated = 0;
    let fresh = 0;
    for (const run of runs) {
      if (shouldSkipRun(run)) continue;
      const existing = await this.deps.repository.findRunByGithubId(inst.id, run.id);
      if (existing && existing.status !== 'running') continue;
      if (!existing && fresh >= MAX_NEW_RUNS_PER_REPO) continue;

      const ranAt = new Date(run.run_started_at ?? run.created_at);
      if (run.status !== 'completed') {
        if (existing) continue;
        const inserted = await this.deps.repository.insertRunningRun({
          installationId: inst.id,
          githubRunId: run.id,
          prNumber: run.pr_number,
          ranAt,
          githubUrl: run.html_url,
        });
        if (inserted) {
          fresh++;
          ingested++;
        }
        continue;
      }

      const file = await actions.readRunArtifactFile(
        ref,
        run.id,
        ARTIFACT_NAME,
        ARTIFACT_FILE,
        { maxBytes: ARTIFACT_MAX_BYTES },
      );
      const parsed = parseArtifact(file, inst.manifestName);
      const status: CiRunStatus = mapRunStatus(run, parsed);
      const artifact = parsed.ok ? parsed.artifact : null;
      const counts = {
        critical: artifact?.critical ?? 0,
        warning: artifact?.warning ?? 0,
        suggestion: artifact?.suggestion ?? 0,
      };
      let error: string | null = null;
      if (!parsed.ok) error = parsed.reason;
      else if (status === 'failed') error = `Job concluded with ${run.conclusion ?? 'no result'}`;

      await this.deps.repository.recordCompletedRun({
        workspaceId,
        installationId: inst.id,
        agentId: inst.agentId,
        repo: inst.repo,
        model: inst.agentModel,
        githubRunId: run.id,
        prNumber: run.pr_number ?? artifact?.pr_number ?? null,
        ranAt,
        status,
        agentRunStatus: toAgentRunStatus(status),
        findingsCount: artifact ? artifact.findings_count : null,
        costUsd: artifact ? artifact.cost_usd : null,
        durationMs: artifact?.duration_ms ?? null,
        critical: artifact ? counts.critical : null,
        warning: artifact ? counts.warning : null,
        suggestion: artifact ? counts.suggestion : null,
        githubUrl: run.html_url,
        error,
        blockers: artifact ? blockersFromCounts(counts, inst.ciFailOn) : null,
      });
      if (existing) updated++;
      else {
        fresh++;
        ingested++;
      }
    }
    return { ingested, updated };
  }

  private async requireAgent(workspaceId: string, agentId: string): Promise<CiAgent> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    return agent;
  }

  private assertExportable(agent: CiAgent): void {
    if (!agent.enabled) throw agentDisabled();
    if (agent.provider !== 'openrouter') throw unsupportedProvider();
  }

  /** Agent exists + is exportable + repo is connected + no other agent owns the repo. */
  private async guard(
    workspaceId: string,
    agentId: string,
    repo: string,
  ): Promise<{ agent: CiAgent; repoRow: CiRepoRow }> {
    const agent = await this.requireAgent(workspaceId, agentId);
    this.assertExportable(agent);
    const repoRow = await this.deps.repos.findByFullName(workspaceId, repo);
    if (!repoRow) throw new NotFoundError(`Repository ${repo} is not connected`);
    const other = await this.deps.repository.findOtherAgentInstallation(
      workspaceId,
      repoRow.fullName,
      agent.id,
    );
    if (other) throw repoHasOtherAgent(repoRow.fullName);
    return { agent, repoRow };
  }

  /** The bundle is read first: a missing bundle refuses the whole export. */
  private async readBundle(): Promise<string> {
    const bundle = await this.deps.runnerBundle.read();
    if (bundle === null) throw runnerBundleMissing(this.deps.runnerBundle.location);
    return bundle;
  }

  private async buildFiles(
    workspaceId: string,
    agent: CiAgent,
    repoRow: CiRepoRow,
    opts: Pick<CiPreviewInput, 'triggers' | 'post_as'>,
  ): Promise<{ files: CiFile[]; manifestSlug: string }> {
    const bundle = await this.readBundle();
    const existing = await this.deps.repository.findInstallation(
      workspaceId,
      agent.id,
      repoRow.fullName,
    );
    return this.buildFilesWith(workspaceId, agent, repoRow, existing, bundle, opts);
  }

  private async buildFilesWith(
    workspaceId: string,
    agent: CiAgent,
    repoRow: CiRepoRow,
    existing: InstallationRecord | undefined,
    bundle: string,
    opts: Pick<CiPreviewInput, 'triggers' | 'post_as'>,
  ): Promise<{ files: CiFile[]; manifestSlug: string }> {
    // Local-run parity: only linked AND enabled skills travel with the agent.
    const linked = await this.deps.agents.linkedSkills(agent.id);
    const skills = uniqueSkillSlugs(linked.map((l) => l.skill).filter((s) => s.enabled));
    const memory = await this.deps.repository.memoryForExport(
      workspaceId,
      repoRow.id,
      repoRow.fullName,
    );
    const manifestSlug = existing?.manifestSlug ?? slugify(agent.name);
    const files = buildCiFiles({
      manifestSlug,
      manifestYaml: renderManifestYaml(
        buildManifest(agent, skills.map((s) => s.slug)),
      ),
      skills,
      memoryJsonl: renderMemoryJsonl(memory),
      runnerBundle: bundle,
      workflow: renderWorkflow({ triggers: opts.triggers, postAs: opts.post_as }),
    });
    return { files, manifestSlug };
  }

  /** Commit to the CI branch and open (or reuse) the PR into the default branch. */
  private async publish(repoRow: CiRepoRow, files: CiFile[], agentName: string): Promise<string> {
    let gh: GitHubClient;
    try {
      gh = await this.deps.github();
    } catch (err) {
      if (err instanceof ConfigError) throw githubTokenMissing();
      throw err;
    }
    const ref = { owner: repoRow.owner, name: repoRow.name };
    await gh.commitFiles(ref, {
      branch: CI_BRANCH,
      base: repoRow.defaultBranch,
      message: PR_TITLE,
      files: files.map((f) => ({ path: f.path, contents: f.contents })),
    });
    const open = await gh.findOpenPr(ref, CI_BRANCH);
    if (open) return open.url;
    try {
      const pr = await gh.openPullRequest(ref, {
        title: PR_TITLE,
        head: CI_BRANCH,
        base: repoRow.defaultBranch,
        body: prBody(agentName),
      });
      return pr.url;
    } catch (err) {
      // Lost a race with another request: the PR exists now, so reuse it.
      if (/already exists/i.test(err instanceof Error ? err.message : '')) {
        const raced = await gh.findOpenPr(ref, CI_BRANCH);
        if (raced) return raced.url;
      }
      throw err;
    }
  }
}

function prBody(agentName: string): string {
  return [
    `Adds the DevDigest review agent "${agentName}" as a GitHub Actions check.`,
    '',
    '- Add the repository secret `OPENROUTER_API_KEY` before merging; this PR\'s own check fails until it is set.',
    '- To block merges, add the required status check `DevDigest Review / review` in branch protection.',
    '- Pull requests from forks are skipped.',
  ].join('\n');
}
