import { createHash } from 'node:crypto';
import type {
  Agent,
  CiExport,
  CiExportInput,
  CiFile,
  CiInstallation,
  CiPreview,
  CiUpdateResult,
  Repo,
} from '@devdigest/shared';
import { AppError, ConflictError, NotFoundError, UnprocessableError, UpstreamError } from '../../platform/errors.js';
import {
  AGENTS_DIR,
  CI_BRANCH,
  CI_COMMIT_MESSAGE,
  CI_PR_BODY,
  CI_PR_TITLE,
  GENERATOR_VERSION,
  MEMORY_PATH,
  RUNNER_PATH,
  SKILLS_DIR,
  WORKFLOW_PATH,
} from './constants.js';
import {
  applyEdits,
  assignSlugs,
  buildManifest,
  findSecret,
  isOutdated,
  toSlug,
  versionComment,
} from './domain.js';
import type {
  CiAgents,
  CiGitHub,
  CiRepos,
  CiSkills,
  CiStore,
  Clock,
  RunnerBundle,
  StoredInstallation,
  YamlWriter,
  ZipWriter,
} from './ports.js';
import { renderWorkflow } from './workflow.js';

export interface CiServiceDeps {
  agents: CiAgents;
  skills: CiSkills;
  repos: CiRepos;
  store: CiStore;
  github: () => Promise<CiGitHub>;
  yaml: YamlWriter;
  zip: ZipWriter;
  runner: RunnerBundle;
  clock: Clock;
}

interface Bundle {
  agent: Agent;
  repo: Repo;
  /** Every file; the runner carries its full text only when `fullRunner` was asked for. */
  files: CiFile[];
  runnerText: string;
  hash: string;
}

/** Export-to-CI: the bundle preview, the export as a pull request, the zip and the installations. */
export class CiService {
  constructor(private deps: CiServiceDeps) {}

  async preview(ws: string, agentId: string, input: CiExportInput): Promise<CiPreview> {
    const b = await this.buildBundle(ws, agentId, input);
    return { files: b.files, generator_version: GENERATOR_VERSION, config_hash: b.hash };
  }

  async export(ws: string, agentId: string, input: CiExportInput): Promise<CiExport> {
    const b = await this.buildBundle(ws, agentId, input);
    const files = this.finalFiles(b, input);
    const prUrl = await this.publish(b.repo, files);
    const options = { post_as: input.post_as, triggers: input.triggers };
    const stored = await this.deps.store.upsertInstallation({
      workspaceId: ws,
      agentId,
      repo: b.repo.full_name,
      target: input.target,
      generatorVersion: GENERATOR_VERSION,
      configHash: b.hash,
      prUrl,
      state: 'pr_open',
      options,
      checkedAt: this.deps.clock(),
    });
    return {
      installation: this.toContract(stored, b.hash, null),
      files: files.map((f) => (f.path === RUNNER_PATH ? { ...f, contents: '' } : f)),
      pr_url: prUrl,
    };
  }

  async zip(ws: string, agentId: string, input: CiExportInput): Promise<Uint8Array> {
    const b = await this.buildBundle(ws, agentId, input);
    const files = this.finalFiles(b, input);
    return this.deps.zip.zip(files.map((f) => ({ path: f.path, contents: f.contents })));
  }

  async installations(ws: string, agentId: string): Promise<CiInstallation[]> {
    const agent = await this.requireAgent(ws, agentId);
    const stored = await this.deps.store.installationsForAgent(ws, agentId);
    if (stored.length === 0) return [];
    const { hash } = await this.config(agent);
    const latest = await this.deps.store.latestRunByInstallation(
      ws,
      stored.map((s) => s.id),
    );
    return stored.map((s) => this.toContract(s, hash, latest.get(s.id) ?? null));
  }

  /** Re-export every outdated installation of the agent from its stored options. */
  async update(ws: string, agentId: string): Promise<CiUpdateResult> {
    const agent = await this.requireAgent(ws, agentId);
    const stored = await this.deps.store.installationsForAgent(ws, agentId);
    const { hash } = await this.config(agent);
    const results: CiUpdateResult['results'] = [];
    for (const s of stored) {
      if (!isOutdated(s, { hash, version: GENERATOR_VERSION })) continue;
      try {
        const out = await this.export(ws, agentId, {
          repo: s.repo,
          target: s.target_type,
          post_as: s.options.post_as,
          triggers: s.options.triggers,
          action: 'open_pr',
          base: 'main',
          files: [],
        });
        results.push({ installation_id: s.id, repo: s.repo, pr_url: out.pr_url, error: null });
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        results.push({
          installation_id: s.id,
          repo: s.repo,
          pr_url: null,
          error: { code: err.code, message: err.message },
        });
      }
    }
    return { results };
  }

  // ------------------------------------------------------------ internals

  private async requireAgent(ws: string, agentId: string): Promise<Agent> {
    const agent = await this.deps.agents.getById(ws, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    return agent;
  }

  /** The manifest, the skill files and the hash of the agent's current configuration. */
  private async config(agent: Agent): Promise<{
    manifest: ReturnType<typeof buildManifest>;
    agentSlug: string;
    skillFiles: { slug: string; body: string }[];
    hash: string;
  }> {
    const skills = await this.deps.skills.effectiveSkills(agent.id);
    const slugs = assignSlugs(skills, 'skill');
    const skillFiles = skills.map((s) => ({ slug: slugs.get(s.id) ?? toSlug(s.name, `skill-${s.id.slice(0, 8)}`), body: s.body }));
    const manifest = buildManifest(
      agent,
      skillFiles.map((s) => s.slug),
    );
    const hash = createHash('sha256')
      .update(JSON.stringify({ manifest, skills: skillFiles }))
      .digest('hex');
    return { manifest, agentSlug: toSlug(agent.name, `agent-${agent.id.slice(0, 8)}`), skillFiles, hash };
  }

  private async buildBundle(ws: string, agentId: string, input: CiExportInput): Promise<Bundle> {
    const agent = await this.requireAgent(ws, agentId);
    const repo = await this.deps.repos.findByFullName(ws, input.repo);
    if (!repo) throw new NotFoundError('Repository not found');
    const other = await this.deps.store.installationForRepo(ws, repo.full_name);
    if (other && other.agent_id !== agentId) {
      const otherAgent = await this.deps.agents.getById(ws, other.agent_id);
      throw new ConflictError(
        'repo_has_other_agent',
        `${repo.full_name} already has the agent ${otherAgent?.name ?? other.agent_id} installed`,
        { agent_id: other.agent_id, agent_name: otherAgent?.name ?? null },
      );
    }
    const runnerText = await this.deps.runner.read();
    if (runnerText === null) {
      throw new ConflictError(
        'runner_bundle_missing',
        'Runner bundle not built — run: cd agent-runner && pnpm install && pnpm build',
      );
    }
    const cfg = await this.config(agent);
    const files: CiFile[] = [
      {
        path: `${AGENTS_DIR}/${cfg.agentSlug}.yaml`,
        contents: `${versionComment()}\n${this.deps.yaml.stringify(cfg.manifest)}`,
        editable: true,
      },
      ...cfg.skillFiles.map((s) => ({ path: `${SKILLS_DIR}/${s.slug}.md`, contents: s.body, editable: true })),
      { path: MEMORY_PATH, contents: '', editable: true },
      { path: RUNNER_PATH, contents: '', editable: false, size_bytes: Buffer.byteLength(runnerText, 'utf8') },
      {
        path: WORKFLOW_PATH,
        contents: renderWorkflow({ postAs: input.post_as, triggers: input.triggers }),
        editable: true,
      },
    ];
    return { agent, repo, files, runnerText, hash: cfg.hash };
  }

  /** Apply the studio's edits, scan for credentials, then put the full runner text in. */
  private finalFiles(b: Bundle, input: CiExportInput): CiFile[] {
    const edited = applyEdits(b.files, input.files);
    const hit = findSecret(edited);
    if (hit) {
      throw new UnprocessableError('secret_in_bundle', `Credential-shaped value in ${hit.path}`, { path: hit.path });
    }
    return edited.map((f) => (f.path === RUNNER_PATH ? { ...f, contents: b.runnerText } : f));
  }

  /** One commit to the CI branch, then the open pull request (reused when it exists). */
  private async publish(repo: Repo, files: CiFile[]): Promise<string | null> {
    const ref = { owner: repo.owner, name: repo.name };
    const github = await this.deps.github();
    try {
      await github.commitFiles(ref, {
        branch: CI_BRANCH,
        base: repo.default_branch,
        message: CI_COMMIT_MESSAGE,
        files: files.map((f) => ({ path: f.path, contents: f.contents })),
      });
      const open = await github.findOpenPr(ref, CI_BRANCH);
      if (open) return open.url;
      const pr = await github.openPullRequest(ref, {
        title: CI_PR_TITLE,
        head: CI_BRANCH,
        base: repo.default_branch,
        body: CI_PR_BODY,
      });
      return pr.url;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new UpstreamError('github_refused', err instanceof Error ? err.message : 'GitHub refused the request');
    }
  }

  private toContract(
    s: StoredInstallation,
    currentHash: string,
    latest: { ran_at: string | null; status: string | null } | null,
  ): CiInstallation {
    return {
      id: s.id,
      agent_id: s.agent_id,
      repo: s.repo,
      target_type: s.target_type,
      installed_at: s.installed_at.toISOString(),
      generator_version: s.generator_version,
      pr_url: s.pr_url,
      state: s.state,
      outdated: isOutdated(s, { hash: currentHash, version: GENERATOR_VERSION }),
      options: s.options,
      last_checked_at: s.last_checked_at ? s.last_checked_at.toISOString() : null,
      latest_run: latest,
    };
  }
}
