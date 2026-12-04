import type {
  IntentConfidence,
  IntentRiskArea,
  IntentSource,
  IssueMeta,
  LLMProvider,
  PrIntentRecord,
  Provider,
  RepoRef,
} from '@devdigest/shared';

/**
 * Intent module (M3) — domain types and ports (rings 1–2). No Drizzle, no
 * Fastify: the service depends only on these; `repository.ts` implements the
 * repository ports and `routes.ts` / `index.ts` wire the rest from the container.
 */

/** A persisted intent (domain shape, not the DB row). */
export interface StoredIntent {
  prId: string;
  intent: string;
  inScope: string[];
  outOfScope: string[];
  riskAreas: IntentRiskArea[];
  sources: IntentSource[];
  confidence: IntentConfidence | null;
  confidenceScore: number | null;
  headSha: string | null;
  inputsHash: string | null;
  provider: string | null;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  derivedAt: Date;
}

export type NewStoredIntent = Omit<StoredIntent, 'derivedAt'>;

/** The ONLY owner of `pr_intent`. */
export interface IntentRepositoryPort {
  get(prId: string): Promise<StoredIntent | undefined>;
  upsert(row: NewStoredIntent): Promise<StoredIntent>;
}

/** A changed file of the PR (patch = the persisted unified-diff hunk text). */
export interface IntentFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

/** Everything the derivation reads from our own DB for one PR. */
export interface IntentPullContext {
  pull: {
    id: string;
    number: number;
    title: string;
    body: string | null;
    branch: string;
    base: string;
    headSha: string;
  };
  repo: { ref: RepoRef; fullName: string };
  /** Commit messages, oldest first. */
  commits: string[];
  files: IntentFile[];
}

/** Workspace-scoped loader for a PR + its repo, commits and files. */
export interface IntentPullsPort {
  load(workspaceId: string, prId: string): Promise<IntentPullContext | undefined>;
  /** Current head SHA of a PR (for `stale`), undefined when not in the workspace. */
  headSha(workspaceId: string, prId: string): Promise<string | undefined>;
}

/** Structured (pino-compatible) logger. Never receives issue/spec bodies. */
export interface IntentLogger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
}

/** Live Log / run-trace sink (the run executor bridges it to its RunLogger). */
export interface IntentProgress {
  info(msg: string): void;
  tool(msg: string): void;
  result(msg: string): void;
  warn(msg: string): void;
}

export interface IntentServiceDeps {
  intents: IntentRepositoryPort;
  pulls: IntentPullsPort;
  /** GitHub issue lookup; throws on 401/403/404/network (→ `unreachable`). */
  issue(repo: RepoRef, n: number): Promise<IssueMeta>;
  /** `git show <ref>:<path>`; throws when unreadable. */
  readFileAt(repo: RepoRef, ref: string, path: string): Promise<string>;
  /** The provider + model chosen for `review_intent` (no LLM construction). */
  modelChoice(workspaceId: string): Promise<{ provider: Provider; model: string }>;
  /** Build the LLM client; throws when the provider key is missing. */
  llm(provider: Provider): Promise<LLMProvider>;
  log: IntentLogger;
}

/** What a review run gets back from the intent step. */
export interface DerivedIntent {
  record: PrIntentRecord;
  /** Spec/plan paths actually read (→ run trace `specs_read`). */
  specsRead: string[];
}

/**
 * The port the review run executor depends on. Best-effort by contract:
 * resolves `null` instead of throwing.
 */
export interface IntentDeriver {
  deriveForReview(
    workspaceId: string,
    prId: string,
    progress: IntentProgress,
  ): Promise<DerivedIntent | null>;
}

/** A reference found in the PR text. */
export interface IntentReferences {
  /** Same-repo issue numbers to fetch (keyword refs first; max 3). */
  issues: number[];
  /** Repo-relative spec/plan paths to read at the head SHA (max 3). */
  specs: { path: string; kind: 'spec' | 'plan' }[];
  /** Recorded only: external URLs, cross-repo issues, Jira keys. */
  notFetched: IntentSource[];
}

/** One untrusted source text handed to the classifier. */
export interface SourceText {
  kind: IntentSource['kind'];
  ref: string;
  text: string;
}
