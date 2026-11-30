import type {
  GitHubClient,
  IntentCallTrace,
  IntentConfidence,
  IntentSource,
  LLMProvider,
  PrIntentRecord,
  Provider,
} from '@devdigest/shared';

/** Application ring: what the intent use cases need from the outside, in domain types. */

/** The PR an intent is derived for, with its repo coordinates. */
export interface IntentPull {
  id: string;
  number: number;
  title: string;
  body: string | null;
  headSha: string;
  owner: string;
  name: string;
}

/** A changed file as persisted (`pr_files`); only hunk headers of `patch` leave the server. */
export interface IntentPullFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

export interface NewPrIntent {
  prId: string;
  headSha: string;
  summary: string;
  inScope: string[];
  outOfScope: string[];
  confidence: IntentConfidence;
  sources: IntentSource[];
  missingContext: string[];
  provider: string;
  model: string;
  trace: IntentCallTrace;
}

export interface IntentRepository {
  /** The PR, scoped to the workspace. */
  findPull(workspaceId: string, prId: string): Promise<IntentPull | null>;
  listFiles(workspaceId: string, prId: string): Promise<IntentPullFile[]>;
  /** The stored intent of a workspace PR, or null. */
  get(workspaceId: string, prId: string): Promise<PrIntentRecord | null>;
  /** Insert or replace the PR's intent (one row per PR). */
  /** Scoped like the reads: null when the PR is not in the workspace. */
  upsert(workspaceId: string, intent: NewPrIntent): Promise<PrIntentRecord | null>;
  /** Refresh the persisted PR body/head SHA when GitHub has newer values. */
  syncPullSnapshot(workspaceId: string, prId: string, snapshot: { body: string | null; headSha: string }): Promise<void>;
}

/** The GitHub reads the intent sources need. */
export type IntentGitHub = Pick<GitHubClient, 'getPullRequest' | 'getIssue' | 'getClosingIssues' | 'getRepoFile'>;

/** GitHub client resolved lazily (the token is read at call time); throws when not configured. */
export type GitHubFactory = () => Promise<IntentGitHub>;

/** The workspace's model for the `review_intent` feature (Settings → Feature Models). */
export type ModelResolver = (workspaceId: string) => Promise<{ provider: Provider; model: string }>;

/** Builds the provider client lazily: API keys are resolved at call time. */
export type LlmFactory = (provider: Provider) => Promise<LLMProvider>;

/** Token counter for prompt estimates. */
export interface TokenCounter {
  count(text: string): number;
}

/** Structured log sink (Fastify's logger satisfies it). */
export interface Logger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}

/** Live Log sink of a review run (RunLogger satisfies it). */
export interface IntentEvents {
  info(msg: string): void;
  tool(msg: string): void;
}
