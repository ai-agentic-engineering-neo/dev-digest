/**
 * Module types for eval. The repository returns these (never Drizzle
 * `$inferSelect` rows), so services and the executor stay free of `db/schema`.
 */
import type {
  EvalCaseStatus,
  EvalExpectation,
  EvalMetrics,
  EvalPrMeta,
  EvalResultStatus,
  EvalRunReason,
  EvalRunStatus,
  EvalSkillRef,
  Provider,
} from '@devdigest/shared';

export interface FrozenSkill {
  id: string;
  name: string;
  description: string;
  version: number;
  body: string;
}

export interface FrozenCase {
  case_id: string;
  name: string;
  input_diff: string;
  pr_meta: EvalPrMeta;
  expectations: EvalExpectation[];
}

/** What a run freezes at start (REQ-22). */
export interface RunSnapshot {
  system_prompt: string;
  skills: FrozenSkill[];
  cases: FrozenCase[];
  /** Skill runs only: the host agent as frozen at start. */
  host?: { id: string; name: string; version: number };
}

/** Who owns a dataset / a case set / a run: one agent or one skill. */
export type EvalOwner = { kind: 'agent'; agentId: string } | { kind: 'skill'; skillId: string };

export interface EvalCaseRecord {
  id: string;
  agentId: string | null;
  skillId: string | null;
  name: string;
  status: EvalCaseStatus;
  inputDiff: string;
  inputFiles: string[];
  prMeta: EvalPrMeta;
  expectations: EvalExpectation[];
  sourceFindingId: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewCaseRecord {
  workspaceId: string;
  /** Exactly one of `agentId` / `skillId` is set. */
  agentId: string | null;
  skillId: string | null;
  name: string;
  status: EvalCaseStatus;
  inputDiff: string;
  inputFiles: string[];
  prMeta: EvalPrMeta;
  expectations: EvalExpectation[];
  sourceFindingId: string | null;
  notes: string | null;
}

export interface CasePatchRecord {
  name?: string;
  status?: EvalCaseStatus;
  inputDiff?: string;
  inputFiles?: string[];
  prMeta?: EvalPrMeta;
  expectations?: EvalExpectation[];
  notes?: string | null;
  sourceFindingId?: string | null;
}

export interface CaseLastResult {
  caseId: string;
  runId: string;
  status: EvalResultStatus;
  trialsPassed: number;
  trialsTotal: number;
  expectedCount: number;
  foundCount: number;
}

/** Everything the preview needs about a finding, read-only. */
export interface FindingPreviewSource {
  finding: {
    id: string;
    title: string;
    file: string;
    startLine: number;
    endLine: number;
    severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
    category: string;
    acceptedAt: Date | null;
    dismissedAt: Date | null;
    reviewAgentId: string | null;
  };
  pull: { id: string; title: string; body: string | null };
  files: { path: string; patch: string | null }[];
  agent: { id: string; name: string } | null;
  existingCaseId: string | null;
  existingNames: string[];
}

export interface NewRunRecord {
  workspaceId: string;
  owner: EvalOwner;
  /** Skill runs: the live host agent (frozen copy is in `snapshot.host`). */
  hostAgentId?: string;
  trials: number;
  datasetVersion: number;
  agentVersion: number;
  provider: Provider;
  model: string;
  strategy: string;
  snapshot: RunSnapshot;
}

/** Run as read by the executor: only the frozen inputs. */
export interface FrozenRun {
  id: string;
  status: EvalRunStatus;
  provider: Provider;
  model: string;
  strategy: string;
  trials: number;
  snapshot: RunSnapshot;
}

export interface ResultRecord {
  caseId: string;
  caseName: string;
  trial: number;
  status: EvalResultStatus;
  error: string | null;
  findings: {
    file: string;
    start_line: number;
    end_line: number;
    severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
    category: string;
    title: string;
  }[];
  groundedCount: number;
  droppedCount: number;
  outcomes: unknown[];
  durationMs: number;
  costUsd: number | null;
}

export interface FinishRecord {
  status: Exclude<EvalRunStatus, 'running'>;
  reason: Exclude<EvalRunReason, null> | null;
  metrics: EvalMetrics | null;
  costUsd: number | null;
  costPartial: boolean;
  finishedAt: Date;
}

export interface RunRecord {
  id: string;
  workspaceId: string;
  agentId: string;
  agentName: string;
  status: EvalRunStatus;
  reason: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  agentVersion: number;
  provider: Provider;
  model: string;
  strategy: string;
  skills: EvalSkillRef[];
  datasetVersion: number;
  caseCount: number;
  trials: number;
  progressCompleted: number;
  progressTotal: number;
  metrics: EvalMetrics | null;
  costUsd: number | null;
  costPartial: boolean;
}

/**
 * A skill run. `agentId`/`agentName`/`agentVersion` are the frozen host;
 * `hostDeleted` is true once the live host agent is gone.
 */
export interface SkillRunRecord extends RunRecord {
  skillId: string;
  skill: EvalSkillRef;
  hostDeleted: boolean;
}

export interface RunDetailRecord extends RunRecord {
  systemPrompt: string;
  results: ResultRecord[];
}

export interface DashboardAgentRecord {
  agentId: string;
  name: string;
  provider: Provider;
  model: string;
  enabled: boolean;
  runningRunId: string | null;
  latest: RunRecord | null;
  sparkline: { recall: number | null; precision: number | null; groundingPassRate: number | null }[];
}
