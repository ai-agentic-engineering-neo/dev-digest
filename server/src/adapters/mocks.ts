import type { z } from 'zod';
import type {
  LLMProvider,
  ModelInfo,
  CompletionRequest,
  CompletionResult,
  StructuredRequest,
  StructuredResult,
  Embedder,
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  OpenPrPayload,
  CommitFilesPayload,
  IssueMeta,
  IssueRef,
  PriorEntry,
  GitClient,
  CloneOptions,
  UnifiedDiff,
  BlameLine,
  GitCommit,
  CodeIndex,
  CodeMatch,
  CodeSymbol,
  CodeReference,
  AuthProvider,
  AuthUser,
  AuthWorkspace,
  SecretsProvider,
  SecretKey,
} from '@devdigest/shared';
import { parseUnifiedDiff } from './git/diff-parser.js';
import type { CiActions } from '../modules/ci/ports.js';
import type { WorkflowRunMeta } from '../modules/ci/domain.js';

/**
 * Deterministic MOCK adapters for tests/dev — NO real network. Each mirrors the
 * adapter interface. The mock LLM returns a caller-supplied fixture (or a default)
 * for completeStructured, so review/grounding flows can be tested end-to-end.
 */

// ---------- Mock LLM ----------
export interface MockLLMOptions {
  models?: ModelInfo[];
  /** Fixture returned by completeStructured (validated against the schema). */
  structured?: unknown;
  /**
   * Per-schemaName fixtures for multi-call flows (e.g. the conventions 2-step
   * dialogue: 'ConventionFileSelection' then 'ConventionExtraction'). Looked up
   * by req.schemaName; falls back to `structured` when no entry matches.
   */
  structuredBySchema?: Record<string, unknown>;
  completionText?: string;
  embedding?: number[];
}

export class MockLLMProvider implements LLMProvider {
  readonly id: 'openai' | 'anthropic';
  public calls: { method: string; req: unknown }[] = [];

  constructor(
    id: 'openai' | 'anthropic' = 'openai',
    private opts: MockLLMOptions = {},
  ) {
    this.id = id;
  }

  async listModels(): Promise<ModelInfo[]> {
    this.calls.push({ method: 'listModels', req: null });
    return (
      this.opts.models ?? [
        { id: 'gpt-4.1', provider: this.id === 'anthropic' ? 'anthropic' : 'openai' },
      ]
    );
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push({ method: 'complete', req });
    return {
      text: this.opts.completionText ?? 'mock completion',
      model: req.model,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
    };
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls.push({ method: 'completeStructured', req });
    const fixture = this.opts.structuredBySchema?.[req.schemaName] ?? this.opts.structured ?? {};
    const parsed = (req.schema as z.ZodType<T>).safeParse(fixture);
    if (!parsed.success) {
      throw new Error(`MockLLMProvider fixture failed schema: ${parsed.error.message}`);
    }
    return {
      data: parsed.data,
      model: req.model,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
      raw: JSON.stringify(fixture),
      attempts: 1,
    };
  }

  async embed(texts: string[]): Promise<number[][]> {
    this.calls.push({ method: 'embed', req: texts });
    return texts.map(() => this.opts.embedding ?? new Array(1536).fill(0));
  }
}

// ---------- Mock Embedder ----------
export class MockEmbedder implements Embedder {
  readonly dims = 1536;
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((_, i) => new Array(1536).fill(0).map((_, j) => (i + j) % 2));
  }
}

// ---------- Mock GitHub ----------
export interface MockGitHubOptions {
  pulls?: PrMeta[];
  detail?: Partial<PrDetail>;
  login?: string;
  /** Existing inline review comments returned by listReviewComments. */
  comments?: PrReviewComment[];
  /** Issues returned by listClosingIssues; `'throw'` makes it fail (GraphQL scope/rate limit). */
  closingIssues?: IssueRef[] | 'throw';
  /** File contents keyed `ref:path` for getFileContent (missing key → null). */
  files?: Record<string, string>;
  /** Issues returned by getIssue, keyed by number (missing → a generic issue). */
  issues?: Record<number, IssueMeta>;
  /** Earlier PRs returned by listPullsTouchingFiles (default none). */
  priorPulls?: PriorEntry[];
  /** Completed workflow runs for the CI ingest; `'throw'` makes the listing fail. */
  workflowRuns?: WorkflowRunMeta[] | 'throw';
  /** Result artifact per run id (missing → no artifact). */
  artifacts?: Record<number, { id: number; size_bytes: number; expired: boolean }>;
  /** Artifact file text keyed by artifact id (missing → null). */
  artifactFiles?: Record<number, string>;
  /** `commitFiles` fails with this status/message (e.g. a 403 from a read-only token). */
  commitError?: { status: number; message: string };
  /** `openPullRequest` fails with this status/message. */
  prError?: { status: number; message: string };
  /** Result of `findOpenPr` (default: the PR opened through `openPullRequest`, if any). */
  openPr?: { url: string } | null;
}

function githubError(e: { status: number; message: string }): Error {
  return Object.assign(new Error(e.message), { status: e.status });
}

export class MockGitHubClient implements GitHubClient, CiActions {
  public posted: { n: number; review: GitHubReviewPayload }[] = [];
  public openedPrs: OpenPrPayload[] = [];
  public committed: CommitFilesPayload[] = [];
  public createdComments: CreateReviewCommentInput[] = [];
  /** Every getIssue / listClosingIssues / getFileContent call, so tests can assert "never requested". */
  public calls: { method: string; args: unknown[] }[] = [];

  constructor(private opts: MockGitHubOptions = {}) {}

  async listPullRequests(_repo: RepoRef): Promise<PrMeta[]> {
    return (
      this.opts.pulls ?? [
        {
          number: 482,
          title: 'Add rate limiting to public API endpoints',
          author: 'marisa.koch',
          branch: 'feat/rate-limit-public',
          base: 'main',
          head_sha: 'a1b2c3d4',
          additions: 247,
          deletions: 38,
          files_count: 9,
          status: 'open',
          opened_at: '2026-06-01T00:00:00Z',
          updated_at: '2026-06-01T03:00:00Z',
        },
      ]
    );
  }

  async getPullRequest(_repo: RepoRef, n: number): Promise<PrDetail> {
    const base: PrDetail = {
      number: n,
      title: 'Add rate limiting to public API endpoints',
      author: 'marisa.koch',
      branch: 'feat/rate-limit-public',
      base: 'main',
      head_sha: 'a1b2c3d4',
      additions: 247,
      deletions: 38,
      files_count: 9,
      status: 'open',
      body: 'Add rate limiting. Closes #471.',
      files: [
        {
          path: 'src/config.ts',
          additions: 4,
          deletions: 0,
          patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
        },
      ],
      commits: [
        { sha: 'a1b2c3d4', message: 'Add limiter', author: 'marisa.koch', committed_at: null },
      ],
      linked_issue: null,
    };
    return { ...base, ...this.opts.detail };
  }

  async postReview(_repo: RepoRef, n: number, review: GitHubReviewPayload): Promise<{ id: string }> {
    this.posted.push({ n, review });
    return { id: `mock-review-${n}` };
  }

  async listReviewComments(_repo: RepoRef, _n: number): Promise<PrReviewComment[]> {
    return this.opts.comments ?? [];
  }

  async createReviewComment(
    _repo: RepoRef,
    _n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    this.createdComments.push(input);
    return {
      id: this.createdComments.length,
      path: input.path,
      line: input.line,
      original_line: input.line,
      side: input.side ?? 'RIGHT',
      body: input.body,
      user: this.opts.login ?? 'mock-user',
      created_at: '2026-06-01T00:00:00Z',
      html_url: `https://github.com/mock/mock/pull/1#discussion_r${this.createdComments.length}`,
      in_reply_to_id: input.inReplyTo ?? null,
      is_outdated: false,
    };
  }

  async openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string }> {
    this.calls.push({ method: 'openPullRequest', args: [repo, payload] });
    if (this.opts.prError) throw githubError(this.opts.prError);
    this.openedPrs.push(payload);
    return { url: 'https://github.com/mock/mock/pull/1' };
  }

  async commitFiles(repo: RepoRef, payload: CommitFilesPayload): Promise<{ branch: string }> {
    this.calls.push({ method: 'commitFiles', args: [repo, payload] });
    if (this.opts.commitError) throw githubError(this.opts.commitError);
    this.committed.push(payload);
    return { branch: payload.branch };
  }

  async findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string } | null> {
    this.calls.push({ method: 'findOpenPr', args: [repo, branch] });
    if (this.opts.openPr !== undefined) return this.opts.openPr;
    const pr = this.openedPrs.find((p) => p.head === branch);
    return pr ? { url: 'https://github.com/mock/mock/pull/1' } : null;
  }

  async getIssue(repo: RepoRef, n: number): Promise<IssueMeta> {
    this.calls.push({ method: 'getIssue', args: [repo, n] });
    return this.opts.issues?.[n] ?? { number: n, title: `Issue #${n}`, body: 'mock issue', state: 'open' };
  }

  async listClosingIssues(repo: RepoRef, n: number): Promise<IssueRef[]> {
    this.calls.push({ method: 'listClosingIssues', args: [repo, n] });
    if (this.opts.closingIssues === 'throw') throw new Error('graphql unavailable');
    return this.opts.closingIssues ?? [];
  }

  async getFileContent(
    repo: RepoRef,
    path: string,
    ref: string,
    maxBytes: number,
  ): Promise<string | null> {
    this.calls.push({ method: 'getFileContent', args: [repo, path, ref, maxBytes] });
    return this.opts.files?.[`${ref}:${path}`] ?? null;
  }

  async listPullsTouchingFiles(
    repo: RepoRef,
    files: string[],
    opts: { excludeNumber: number; limit: number },
  ): Promise<PriorEntry[]> {
    this.calls.push({ method: 'listPullsTouchingFiles', args: [repo, files, opts] });
    return (this.opts.priorPulls ?? []).filter((p) => p.number !== opts.excludeNumber).slice(0, opts.limit);
  }

  async currentLogin(): Promise<string> {
    return this.opts.login ?? 'mock-user';
  }

  async listCompletedWorkflowRuns(repo: RepoRef, workflowFile: string, limit: number): Promise<WorkflowRunMeta[]> {
    this.calls.push({ method: 'listCompletedWorkflowRuns', args: [repo, workflowFile, limit] });
    if (this.opts.workflowRuns === 'throw') throw new Error('actions unavailable');
    return (this.opts.workflowRuns ?? []).slice(0, limit);
  }

  async findRunArtifact(
    repo: RepoRef,
    runId: number,
    name: string,
  ): Promise<{ id: number; size_bytes: number; expired: boolean } | null> {
    this.calls.push({ method: 'findRunArtifact', args: [repo, runId, name] });
    return this.opts.artifacts?.[runId] ?? null;
  }

  async downloadArtifactFile(
    repo: RepoRef,
    artifactId: number,
    fileName: string,
    maxBytes: number,
  ): Promise<{ text: string } | { tooLarge: true } | null> {
    this.calls.push({ method: 'downloadArtifactFile', args: [repo, artifactId, fileName, maxBytes] });
    const text = this.opts.artifactFiles?.[artifactId];
    if (text === undefined) return null;
    return Buffer.byteLength(text, 'utf8') > maxBytes ? { tooLarge: true } : { text };
  }
}

// ---------- Mock Git ----------
export interface MockGitOptions {
  diff?: string;
  files?: Record<string, string>;
  /** Name-only diff result (drives the incremental indexer's "changed files since X" path). */
  diffNameOnly?: string[];
  /** Override `currentHead()` so tests can simulate "sha unchanged since last index". */
  head?: string;
  /** Head `currentHead()` returns AFTER `sync()` runs — simulates fetch+reset advancing HEAD. */
  syncedHead?: string;
}

export class MockGitClient implements GitClient {
  public cloned: { repo: RepoRef; url: string }[] = [];
  public syncs: { repo: RepoRef; branch: string }[] = [];
  public removed: RepoRef[] = [];
  private syncedHead?: string;

  constructor(private opts: MockGitOptions = {}) {}

  clonePathFor(repo: RepoRef): string {
    return `/mock/clones/${repo.owner}/${repo.name}`;
  }
  async clone(repo: RepoRef, url: string, _opts?: CloneOptions): Promise<{ path: string }> {
    this.cloned.push({ repo, url });
    return { path: this.clonePathFor(repo) };
  }
  async removeClone(repo: RepoRef): Promise<void> {
    this.removed.push(repo);
  }
  async fetchPullHead(): Promise<void> {}
  async sync(repo: RepoRef, branch: string): Promise<{ head: string }> {
    this.syncs.push({ repo, branch });
    // After a sync, HEAD advances to syncedHead (or stays at head if unset).
    this.syncedHead = this.opts.syncedHead ?? this.opts.head ?? 'a1b2c3d4';
    return { head: this.syncedHead };
  }
  async currentHead(): Promise<string> {
    return this.syncedHead ?? this.opts.head ?? 'a1b2c3d4';
  }
  async diffNameOnly(): Promise<string[]> {
    return this.opts.diffNameOnly ?? [];
  }
  async diff(): Promise<UnifiedDiff> {
    const raw =
      this.opts.diff ??
      'diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';
    return parseUnifiedDiff(raw);
  }
  async blame(): Promise<BlameLine[]> {
    return [{ line: 1, sha: 'a1b2c3d4', author: 'marisa.koch', date: '2026-06-01', summary: 'init' }];
  }
  async log(): Promise<GitCommit[]> {
    return [{ sha: 'a1b2c3d4', message: 'init', author: 'marisa.koch', date: '2026-06-01' }];
  }
  async readFile(_repo: RepoRef, path: string): Promise<string> {
    return this.opts.files?.[path] ?? '';
  }
}

// ---------- Mock CodeIndex ----------
export class MockCodeIndex implements CodeIndex {
  async grep(_repo: RepoRef, pattern: string): Promise<CodeMatch[]> {
    return [{ path: 'src/config.ts', line: 12, text: `match for ${pattern}` }];
  }
  async symbols(_repo: RepoRef): Promise<CodeSymbol[]> {
    return [{ path: 'src/middleware/ratelimit.ts', name: 'rateLimit', kind: 'function', line: 25 }];
  }
  async references(_repo: RepoRef, symbol: string): Promise<CodeReference[]> {
    return [{ fromPath: 'src/api/public/index.ts', toSymbol: symbol, line: 23 }];
  }
}

// ---------- Mock Auth / Secrets ----------
export class MockAuthProvider implements AuthProvider {
  constructor(
    private user: AuthUser = { id: 'u1', email: 'you@local', name: 'You' },
    private workspace: AuthWorkspace = { id: 'w1', name: 'default' },
  ) {}
  async currentUser(): Promise<AuthUser> {
    return this.user;
  }
  async currentWorkspace(): Promise<AuthWorkspace> {
    return this.workspace;
  }
}

export class MockSecretsProvider implements SecretsProvider {
  constructor(private secrets: Partial<Record<string, string>> = {}) {}
  async get(key: SecretKey): Promise<string | undefined> {
    return this.secrets[key as string];
  }
}
