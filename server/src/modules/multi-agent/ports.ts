/**
 * What the multi-agent use cases need from outside. `routes.ts` wires the real
 * implementations (the reviews and agents modules through the container).
 */
import type { Agent, ReviewRecord, ReviewRunTarget, RunSummary } from '@devdigest/shared';
import type { EstimateRun } from './domain.js';

export interface StoredLink {
  runId: string;
  agentId: string;
  agentName: string;
  position: number;
}

/** A multi-run as stored: the PR, the time and its columns, ordered by position. */
export interface StoredMultiRun {
  id: string;
  prId: string;
  ranAt: string;
  links: StoredLink[];
}

export interface MultiRunStore {
  create(input: { workspaceId: string; prId: string; links: StoredLink[] }): Promise<{ id: string; ranAt: string }>;
  getById(workspaceId: string, id: string): Promise<StoredMultiRun | undefined>;
  latestForPull(workspaceId: string, prId: string): Promise<StoredMultiRun | undefined>;
}

/** Minimal structured logger, the same shape the review execution takes (pino-compatible). */
export type Logger = {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
  debug: (obj: unknown, msg?: string) => void;
};

/** Start one review run per agent through the existing review execution. */
export type RunStarter = (
  workspaceId: string,
  prId: string,
  agents: Agent[],
  log?: Logger,
) => Promise<{ runs: ReviewRunTarget[] }>;

export interface RunReader {
  listRunsForPull(workspaceId: string, prId: string): Promise<RunSummary[]>;
  reviewsForPull(prId: string): Promise<ReviewRecord[]>;
}

export interface EstimateReader {
  estimateRunsForAgent(
    workspaceId: string,
    agentId: string,
    model: string,
    prId: string,
    limit: number,
  ): Promise<{ thisPr: EstimateRun | null; recent: EstimateRun[] }>;
  latestReviewSummaries(
    workspaceId: string,
    prId: string,
    agentIds: string[],
  ): Promise<{ agentId: string; summary: string | null }[]>;
}

export interface AgentDirectory {
  list(workspaceId: string): Promise<Agent[]>;
}

export interface PullLookup {
  getById(workspaceId: string, id: string): Promise<{ id: string; number: number; title: string } | undefined>;
}
