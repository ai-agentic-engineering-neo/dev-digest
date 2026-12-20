import type {
  ActiveRun,
  Agent,
  Finding,
  GitClient,
  LLMProvider,
  Provider,
  RunSummary,
  RunTrace,
  UnifiedDiff,
  FindingRecord,
  ReviewRecord,
} from '@devdigest/shared';
import type { RepoIntel } from '../repo-intel/index.js';
import type { EffectiveSkill } from '../skills/index.js';
import type { ContextRunRead } from '../project-context/index.js';
import type { RunEventBus } from '../../platform/run-logger.js';
import type { IntentStepResult } from './domain.js';

/**
 * A2 — what the review use cases need from the outside world. `routes.ts`
 * wires the real implementations; nothing in the service, the run executor or
 * the diff loader names a concrete class.
 */

/** The pull request under review. The pulls repository's `StoredPull` fits. */
export interface ReviewPull {
  id: string;
  repoId: string;
  number: number;
  title: string;
  author: string;
  branch: string;
  base: string;
  headSha: string;
  body: string | null;
}

export interface RepoRef {
  owner: string;
  name: string;
}

/** Pull requests, owned by the pulls module. */
export interface PullAccess {
  getById(workspaceId: string, id: string): Promise<ReviewPull | undefined>;
  filesAndCommits(pullId: string): Promise<{ files: { path: string; patch?: string | null }[] }>;
  /** Record the head SHA a review ran against (PR-list freshness derivation). */
  markReviewed(pullId: string, sha: string): Promise<void>;
}

/** Repos, owned by the repos module. */
export interface RepoLookup {
  getById(workspaceId: string, id: string): Promise<RepoRef | undefined>;
}

/** Agents, owned by the agents module. */
export interface AgentLookup {
  listEnabled(workspaceId: string): Promise<Agent[]>;
  getById(workspaceId: string, id: string): Promise<Agent | undefined>;
}

export interface NewReview {
  workspaceId: string;
  prId: string;
  agentId: string | null;
  runId: string | null;
  kind: 'summary' | 'review';
  verdict: string | null;
  summary: string | null;
  score: number | null;
  model: string | null;
}

export interface RunCompletion {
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
}

/** Everything a successful run stores, saved together or not at all. */
export interface ReviewOutcome {
  runId: string;
  review: NewReview;
  /** The findings that survived grounding. */
  findings: Finding[];
  /** The run's `done` state; `findingsCount` must equal `findings.length`. */
  completion: RunCompletion;
  trace: RunTrace;
}

/** One review that ran outside the studio (a CI run), recorded in `agent_runs`. */
export interface ExternalRunInsert {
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

/** Write path for runs that happened outside the studio. Used by the ci module's ingest. */
export interface ExternalRunStore {
  insertExternalRun(v: ExternalRunInsert): Promise<{ id: string }>;
}

/** Persistence for reviews, findings, agent runs and run traces. */
export interface ReviewStore {
  /**
   * Save a finished run in one transaction: the review, its findings, the
   * run's completion and its trace. Returns null and saves nothing when the run
   * is no longer `running` (cancelled meanwhile).
   */
  saveReviewOutcome(outcome: ReviewOutcome): Promise<{ reviewId: string } | null>;
  /** Reviews for a PR (newest first), each with its findings; `agent_name` unset. */
  reviewsForPull(prId: string): Promise<ReviewRecord[]>;
  /** False when the review is not in the workspace. */
  deleteReview(workspaceId: string, reviewId: string): Promise<boolean>;

  /** The workspace a finding belongs to (through its review), if it exists. */
  findingWorkspace(findingId: string): Promise<string | undefined>;
  setFindingAccepted(findingId: string, at: Date | null): Promise<FindingRecord | undefined>;
  setFindingDismissed(findingId: string, at: Date | null): Promise<FindingRecord | undefined>;

  /** In-flight runs for a PR — the server-side source of truth. */
  activeRunsForPull(
    workspaceId: string,
    prId: string,
  ): Promise<ActiveRun[]>;
  /** All runs for a PR (any status), newest first. */
  listRunsForPull(workspaceId: string, prId: string): Promise<RunSummary[]>;
  deleteAgentRun(workspaceId: string, runId: string): Promise<boolean>;
  /** A run's status in the workspace; undefined when there is no such run. */
  getRunStatus(workspaceId: string, runId: string): Promise<{ status: string | null } | undefined>;
  /** Mark a still-running run as cancelled (no-op if it already finished). */
  cancelRunIfRunning(runId: string): Promise<boolean>;
  /** Create a run in `running` state; returns its id. */
  createAgentRun(values: {
    workspaceId: string;
    agentId: string | null;
    prId: string;
    provider: string | null;
    model: string | null;
  }): Promise<string>;
  /** Record a terminal state; a no-op unless the run is still `running`. */
  completeAgentRun(runId: string, values: RunCompletion): Promise<void>;
  /** Persist the WHOLE run log as ONE document. */
  saveRunTrace(runId: string, trace: RunTrace): Promise<void>;
  getRunTrace(runId: string): Promise<RunTrace | undefined>;
}

/** A resolver, not an instance: the adapter is built from a key that can change. */
export type LlmResolver = (provider: Provider) => Promise<LLMProvider>;

export type DiffSource = Pick<GitClient, 'diff'>;

/** Parses raw unified-diff text. Pure; injected because it lives with the git adapter. */
export type DiffParser = (raw: string) => UnifiedDiff;

/** Skills, owned by the skills module: what a run of this agent loads. */
export interface AgentSkills {
  /** Linked, enabled on the link and enabled globally, in link order. */
  effectiveSkills(agentId: string): Promise<EffectiveSkill[]>;
}

/** The agent's own attached project documents (agents module). */
export interface AgentContextDocs {
  contextPaths(agentId: string, repoId: string): Promise<string[]>;
}

/** The skills' attached project documents (skills module). */
export interface SkillContextDocs {
  contextPathsForSkills(skillIds: readonly string[], repoId: string): Promise<Map<string, string[]>>;
}

/** Reads the attached documents from the repository's clone (project-context module). */
export interface ProjectContextReader {
  readForRun(workspaceId: string, repoId: string, paths: readonly string[]): Promise<ContextRunRead>;
}

/** Counts tokens of a text (the tokenizer adapter's `count`). */
export interface TokenCounter {
  count(text: string): number;
}

/** The repo-intel facade, as far as a review run uses it. */
export type RepoContext = Pick<RepoIntel, 'getCallerSignatures' | 'getRepoMap' | 'getFileRank'>;

/** The live run stream: publish and buffer (via RunLogger), plus cancel and completion. */
export interface RunEvents extends RunEventBus {
  /** Request cancellation: flags the run and aborts its `signal`. */
  cancel(runId: string): void;
  isCancelled(runId: string): boolean;
  /** Aborted when the run is cancelled; the executor passes it to the LLM call. */
  signal(runId: string): AbortSignal;
  /** Forget a cancellation request and the run's signal; the run executor calls it when a run exits. */
  clearCancelled(runId: string): void;
  complete(runId: string): void;
  /** Whether the bus still holds the run's events (live, or recently completed). */
  has(runId: string): boolean;
}

/**
 * The intent step before a review's first agent (M3). Wired in `routes.ts` to
 * the intent module's service; typed with contracts only, so reviews does not
 * import the module. Ordinary failures come back as a result without a record.
 */
export type IntentSource = (workspaceId: string, prId: string, log?: Logger) => Promise<IntentStepResult>;

/** Minimal structured logger (pino-compatible: (obj, msg)) for runtime logs. */
export type Logger = {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
};
