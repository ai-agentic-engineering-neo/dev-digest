/**
 * Ports the (not yet migrated) reviews module needs from other modules.
 * `src/composition.ts` passes the agents, repo-intel and intent facades in; all
 * satisfy these shapes structurally, so this file imports only domain types.
 */
import type { ChangedFile, ReviewFindings } from '../domain/smart-diff.js';

/**
 * Agent lookup. Generic over the agent shape until migration step 4 gives
 * reviews its own agent type (legacy code uses `ReviewAgents<AgentRow>`).
 */
export interface ReviewAgents<A> {
  listEnabled(workspaceId: string): Promise<A[]>;
  getById(workspaceId: string, id: string): Promise<A | undefined>;
  /** Linked AND enabled skills of the agent, in prompt order. */
  promptSkillsFor(workspaceId: string, agentId: string): Promise<ReviewSkill[]>;
}

export type ReviewPromptSkills = Pick<ReviewAgents<unknown>, 'promptSkillsFor'>;

/** The fields reviews reads from a skill that goes into the prompt. */
export interface ReviewSkill {
  id: string;
  version: number;
  name: string;
  type: string;
  description: string;
  body: string;
}

/** One skill that was in a run's prompt. */
export interface UsedSkill {
  skillId: string;
  version: number;
  order: number;
}

export interface RunSkillsRepository {
  /** Snapshot the skills of a completed run; skills deleted meanwhile are skipped. */
  record(workspaceId: string, runId: string, used: UsedSkill[]): Promise<void>;
}

export interface TokenCounter {
  count(text: string): number;
}

/** Repo-intel reads used for prompt enrichment (only the fields reviews reads). */
export interface ReviewRepoIntel {
  getCallerSignatures(
    repoId: string,
    changedFiles: string[],
    limit?: number,
  ): Promise<{ file: string; symbol: string; signature: string }[]>;
  getRepoMap(repoId: string): Promise<{ text: string; tokens: number; cached: boolean; degraded?: boolean }>;
  getFileRank(repoId: string, paths: string[]): Promise<{ path: string; percentile: number }[]>;
}

export interface SmartDiffReader {
  pullExists(workspaceId: string, prId: string): Promise<boolean>;
  listFiles(workspaceId: string, prId: string): Promise<ChangedFile[]>;
  /** Newest review first. */
  listReviewFindings(workspaceId: string, prId: string): Promise<ReviewFindings[]>;
}

/** A file of the run's diff, with its hunks as patch text. */
export interface ReviewChangedFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

/** The derived intent of a PR as one review run sees it. */
export interface ReviewIntentContext {
  /** Body of the prompt's `## Stated intent` slot. */
  slot: string;
  outcome: 'computed' | 'reused';
  confidence: string;
  sourcesUsed: string[];
  missing: string[];
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  /** Null = unknown cost. */
  costUsd: number | null;
}

export interface ReviewIntent {
  /** Null = skipped; `onSkip` gets the reason. */
  forReview(
    workspaceId: string,
    prId: string,
    opts: { changedFiles: ReviewChangedFile[]; onSkip?: (reason: string) => void },
  ): Promise<ReviewIntentContext | null>;
}
