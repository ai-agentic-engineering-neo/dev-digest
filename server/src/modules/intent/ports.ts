import type {
  FeatureModelChoice,
  GitHubClient,
  IntentChangeType,
  IntentConfidence,
  IntentRiskArea,
  IntentSource,
  IntentStatus,
  LLMProvider,
  PrDetail,
  PrIntentRecord,
  Provider,
  Repo,
} from '@devdigest/shared';

/**
 * M3 Intent Layer: what the service needs from outside. Wired in
 * `platform/container.ts`; tests pass in-memory fakes.
 */

/** One classification outcome to store. `created_at` and the cost total are the store's. */
export interface NewIntentRecord {
  prId: string;
  status: IntentStatus;
  intent: string;
  inScope: string[];
  outOfScope: string[];
  changeType: IntentChangeType;
  confidence: IntentConfidence;
  sources: IntentSource[];
  inputHash: string;
  headSha: string | null;
  provider: string | null;
  model: string | null;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  error: string | null;
  riskAreas: IntentRiskArea[];
}

/** Persistence for the latest intent of a PR (the `pr_intent` table). */
export interface IntentStore {
  get(prId: string): Promise<PrIntentRecord | undefined>;
  /**
   * Upsert the PR's record. `total_cost_usd` grows by this call's cost (null
   * counts as 0) in the same statement, so concurrent saves do not lose a cost.
   */
  save(record: NewIntentRecord): Promise<PrIntentRecord>;
}

/** A stored pull request, as far as the intent reads it. Satisfied by the pulls store. */
export interface IntentPull {
  id: string;
  repoId: string;
  number: number;
  title: string;
  body: string | null;
  branch: string;
  headSha: string;
  updatedAt: Date | null;
}

/** The pulls module's store, narrowed. */
export interface IntentPullSource {
  getById(workspaceId: string, id: string): Promise<IntentPull | undefined>;
  filesAndCommits(pullId: string): Promise<Pick<PrDetail, 'files' | 'commits'>>;
}

/** The repos module's store, narrowed. */
export interface IntentRepoLookup {
  getById(workspaceId: string, id: string): Promise<Repo | undefined>;
}

export type IntentGitHub = Pick<GitHubClient, 'getIssue' | 'listClosingIssues' | 'getFileContent'>;

/** A resolver, not an instance: the client is built from a token that can change. */
export type GitHubResolver = () => Promise<IntentGitHub>;

/** Reads a file inside a clone; null when missing, a directory, too large or escaping the clone. */
export type CloneFileReader = (clonePath: string, file: string) => Promise<string | null>;

/** The LLM for a provider. A resolver, so secret changes take effect. */
export type LlmResolver = (provider: Provider) => Promise<LLMProvider>;

/** The workspace's model for the `review_intent` feature (Settings, else the registry default). */
export type FeatureModelResolver = (workspaceId: string) => Promise<FeatureModelChoice>;

/** Structured log sink (pino-compatible). Never receives source content. */
export interface Logger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}
