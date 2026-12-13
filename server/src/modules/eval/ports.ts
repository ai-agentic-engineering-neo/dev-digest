import type {
  Agent,
  EvalCase,
  EvalCaseKind,
  EvalCaseMeta,
  EvalCasePatch,
  EvalConfigSnapshot,
  EvalDroppedFinding,
  EvalExpectation,
  EvalMetrics,
  EvalRunDetail,
  EvalRunScope,
  EvalRunSummary,
  EvalCaseStatus,
  Finding,
  FindingRecord,
  LLMProvider,
  PrFile,
  Provider,
  UnifiedDiff,
} from '@devdigest/shared';

/**
 * What EvalService needs from the outside world. `container.ts` wires the real
 * implementations; tests pass in-memory fakes.
 */

/** A case as a run froze it: the copy every result is scored against. */
export interface FrozenCase {
  id: string;
  version: number;
  name: string;
  kind: EvalCaseKind;
  input_diff: string;
  input_meta: EvalCaseMeta;
  expected_output: EvalExpectation[];
}

export interface NewCaseValues {
  name: string;
  kind: EvalCaseKind;
  status: EvalCaseStatus;
  input_diff: string;
  input_meta: EvalCaseMeta;
  expected_output: EvalExpectation[];
  notes: string | null;
  source_finding_id: string | null;
}

export interface NewEvalRun {
  workspaceId: string;
  agentId: string;
  scope: EvalRunScope;
  label: string | null;
  provider: Provider;
  model: string;
  agentVersion: number;
  datasetVersion: string;
  config: EvalConfigSnapshot;
}

export interface CaseResultWrite {
  status: 'pass' | 'fail' | 'error';
  error: string | null;
  predictions: Finding[] | null;
  dropped: EvalDroppedFinding[] | null;
  matched: number[] | null;
  predictedCount: number | null;
  costUsd: number | null;
  durationMs: number | null;
  finishedAt: Date;
}

export interface RunFinish {
  status: 'done' | 'failed';
  error: string | null;
  metrics: EvalMetrics | null;
  costUsd: number | null;
  durationMs: number;
  finishedAt: Date;
}

/** Persistence for eval cases. */
export interface EvalCaseStore {
  /** Newest first, each with its latest non-pending result of any scope. */
  listForAgent(workspaceId: string, agentId: string): Promise<EvalCase[]>;
  get(workspaceId: string, id: string): Promise<EvalCase | undefined>;
  bySourceFinding(workspaceId: string, findingId: string): Promise<{ id: string; owner_id: string } | undefined>;
  /** Stored at version 1. */
  insert(workspaceId: string, agentId: string, values: NewCaseValues): Promise<EvalCase>;
  /** Applies the patch and increments the version. Undefined when the case is gone. */
  update(workspaceId: string, id: string, patch: EvalCasePatch): Promise<EvalCase | undefined>;
  remove(workspaceId: string, id: string): Promise<boolean>;
  /** The agent's `active` cases, oldest first. */
  activeForAgent(workspaceId: string, agentId: string): Promise<EvalCase[]>;
  /** Per agent with at least one case: total and active counts. */
  countByAgent(workspaceId: string): Promise<{ agentId: string; total: number; active: number }[]>;
}

/** Persistence for eval runs and their per-case results. */
export interface EvalRunStore {
  hasRunning(agentId: string): Promise<boolean>;
  /**
   * One transaction: the run row and one `pending` result per frozen case.
   * `{ conflict: true }` when the agent already has a running run.
   */
  startRun(values: NewEvalRun, frozen: readonly FrozenCase[]): Promise<{ run: EvalRunSummary } | { conflict: true }>;
  saveCaseResult(runId: string, position: number, result: CaseResultWrite): Promise<void>;
  /** Only a run that is still `running` is finished. */
  finishRun(runId: string, values: RunFinish): Promise<void>;
  getDetail(workspaceId: string, runId: string): Promise<EvalRunDetail | undefined>;
  /** Newest first. */
  listRunsForAgent(workspaceId: string, agentId: string, limit: number): Promise<EvalRunSummary[]>;
  /** Runs of any scope since a time, newest first. */
  listSince(workspaceId: string, agentId: string, sinceIso: string, limit: number): Promise<EvalRunSummary[]>;
  /** Done suite runs since a time, newest first. */
  doneSuiteSince(workspaceId: string, agentId: string, sinceIso: string): Promise<EvalRunSummary[]>;
  /** The newest `n` done suite runs, newest first. */
  latestDoneSuite(workspaceId: string, agentId: string, n: number): Promise<EvalRunSummary[]>;
  /** Newest runs across agents, any scope. */
  recent(workspaceId: string, limit: number): Promise<EvalRunSummary[]>;
  /** Marks every `running` run failed / interrupted; returns how many. */
  failInterrupted(now: Date): Promise<number>;
}

/** A finding with its review's agent and pull request (reviews module). */
export interface FindingSource {
  findingForEvalDraft(
    workspaceId: string,
    findingId: string,
  ): Promise<{ finding: FindingRecord; agentId: string | null; prId: string } | undefined>;
}

/** Pull requests (pulls module): title, body and file patches. */
export interface EvalPulls {
  getById(workspaceId: string, id: string): Promise<{ title: string; body: string | null } | undefined>;
  filesAndCommits(prId: string): Promise<{ files: PrFile[] }>;
}

/** Agents (agents module). */
export interface EvalAgents {
  getById(workspaceId: string, id: string): Promise<Agent | undefined>;
  list(workspaceId: string): Promise<Agent[]>;
}

/** The skills a review of the agent would load (skills module). */
export interface EvalSkills {
  effectiveSkills(
    agentId: string,
  ): Promise<{ id: string; name: string; version: number; body: string; type: string; description: string }[]>;
}

/** Resolves the LLM adapter for a provider; throws `NotConfiguredError` without a key. */
export type LlmResolver = (provider: Provider) => Promise<LLMProvider>;
export type DiffParser = (raw: string) => UnifiedDiff;
export type Clock = () => Date;

export interface Logger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
  error(obj: object, msg: string): void;
}
