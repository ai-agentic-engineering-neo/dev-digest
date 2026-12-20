import type {
  Agent,
  CiInstallationOptions,
  CiInstallationState,
  CiRunStatus,
  CiTarget,
  GitHubClient,
  Repo,
  RepoRef,
} from '@devdigest/shared';
import type { EffectiveSkill } from '../skills/index.js';
import type { CiRunFields, WorkflowRunMeta } from './domain.js';

export type { EffectiveSkill };

/** Agents, as far as the ci module needs them. Satisfied by the agents repository. */
export interface CiAgents {
  getById(workspaceId: string, id: string): Promise<Agent | undefined>;
  list(workspaceId: string): Promise<Agent[]>;
}

/** The agent's enabled skills in link order. Satisfied by the skills service. */
export interface CiSkills {
  effectiveSkills(agentId: string): Promise<EffectiveSkill[]>;
}

/** Imported repositories. Satisfied by the repos repository. */
export interface CiRepos {
  findByFullName(workspaceId: string, fullName: string): Promise<Repo | undefined>;
  list(workspaceId: string): Promise<Repo[]>;
}

/** Stored pull requests of a repository. Satisfied by the pulls repository. */
export interface CiPulls {
  listForRepo(repoId: string): Promise<{ number: number; title: string }[]>;
}

export type CiGitHub = Pick<GitHubClient, 'commitFiles' | 'findOpenPr' | 'openPullRequest' | 'getFileContent'>;

/** The GitHub Actions read side (runs and artifacts). */
export interface CiActions {
  listCompletedWorkflowRuns(repo: RepoRef, workflowFile: string, limit: number): Promise<WorkflowRunMeta[]>;
  findRunArtifact(
    repo: RepoRef,
    runId: number,
    name: string,
  ): Promise<{ id: number; size_bytes: number; expired: boolean } | null>;
  downloadArtifactFile(
    repo: RepoRef,
    artifactId: number,
    fileName: string,
    maxBytes: number,
  ): Promise<{ text: string } | { tooLarge: true } | null>;
}

export interface YamlWriter {
  stringify(value: unknown): string;
}

export interface ZipWriter {
  zip(files: { path: string; contents: string }[]): Uint8Array;
}

/** The built runner (`agent-runner/dist/index.js`) text, or null when it is not built. */
export interface RunnerBundle {
  read(): Promise<string | null>;
}

/** The `agent_runs` row of a CI run. Structurally the reviews module's insert. */
export interface ExternalRunValues {
  workspaceId: string;
  agentId: string | null;
  ranAt: Date;
  durationMs: number | null;
  costUsd: number | null;
  findingsCount: number | null;
  blockers: number | null;
  status: 'done' | 'failed';
  error: string | null;
}

export interface ExternalRunWriter {
  insertExternalRun(v: ExternalRunValues): Promise<{ id: string }>;
}

export type Clock = () => Date;

export interface StoredInstallation {
  id: string;
  agent_id: string;
  repo: string;
  target_type: CiTarget;
  installed_at: Date;
  generator_version: number | null;
  config_hash: string | null;
  pr_url: string | null;
  state: CiInstallationState;
  options: CiInstallationOptions;
  last_checked_at: Date | null;
}

export interface UpsertInstallationValues {
  workspaceId: string;
  agentId: string;
  repo: string;
  target: CiTarget;
  generatorVersion: number;
  configHash: string;
  prUrl: string | null;
  state: CiInstallationState;
  options: CiInstallationOptions;
  checkedAt: Date;
}

export interface ClaimRunValues {
  workspaceId: string;
  installationId: string;
  agentId: string;
  repo: string;
  fields: CiRunFields;
}

export interface StoredCiRun {
  id: string;
  ci_installation_id: string | null;
  agent_id: string | null;
  repo: string | null;
  pr_number: number | null;
  head_sha: string | null;
  ran_at: Date | null;
  status: string | null;
  reason: string | null;
  verdict: string | null;
  findings_count: number | null;
  critical: number | null;
  warning: number | null;
  suggestion: number | null;
  cost_usd: number | null;
  duration_ms: number | null;
  github_url: string | null;
  source: string | null;
}

export interface RunListQuery {
  since: Date;
  agentId?: string;
  repo?: string;
  status?: CiRunStatus;
  limit: number;
}

/** Persistence of `ci_installations` and `ci_runs`. */
export interface CiStore {
  upsertInstallation(v: UpsertInstallationValues): Promise<StoredInstallation>;
  installationsForAgent(workspaceId: string, agentId: string): Promise<StoredInstallation[]>;
  installationsForWorkspace(workspaceId: string): Promise<StoredInstallation[]>;
  installationForRepo(workspaceId: string, repo: string): Promise<{ agent_id: string } | undefined>;
  setInstallationState(id: string, state: CiInstallationState, checkedAt: Date): Promise<void>;
  touchChecked(id: string, at: Date): Promise<void>;
  /** Insert the run keyed by its GitHub id; null when it was ingested before. */
  claimRun(v: ClaimRunValues): Promise<string | null>;
  linkRun(ciRunId: string, agentRunId: string): Promise<void>;
  releaseRun(ciRunId: string): Promise<void>;
  /** Ids of the GitHub runs already stored among `githubRunIds`. */
  knownGithubRunIds(githubRunIds: number[]): Promise<Set<number>>;
  latestRunByInstallation(
    workspaceId: string,
    installationIds: string[],
  ): Promise<Map<string, { ran_at: string | null; status: string | null }>>;
  listRuns(workspaceId: string, q: RunListQuery): Promise<StoredCiRun[]>;
}
