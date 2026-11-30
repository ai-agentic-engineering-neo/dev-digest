import type {
  IntentCallTrace,
  IntentSource,
  PrDetail,
  PrIntentRecord,
  PrIntentResponse,
} from '@devdigest/shared';
import {
  buildIntentPrompt,
  classifyIntent,
  hunkHeadersFromPatch,
  type IntentDocInput,
  type IntentInput,
  type IntentIssueInput,
} from '@devdigest/reviewer-core';
import { ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import { FETCH_TIMEOUT_MS, LIMITS, MAX_UNAVAILABLE_SOURCES, TOTAL_FETCH_BUDGET_MS } from './constants.js';
import {
  capIntent,
  classifierLogLine,
  finalConfidence,
  isStale,
  mergeMissingContext,
  parseDocLinks,
  parseIssueRefs,
  sameRepo,
  partsWithTokens,
  sanitizeRef,
  traceSources,
  type RepoCoords,
  type ReviewIntentContext,
  type UnavailableRef,
} from './domain.js';
import type {
  GitHubFactory,
  IntentEvents,
  IntentGitHub,
  IntentPull,
  IntentPullFile,
  IntentRepository,
  LlmFactory,
  Logger,
  ModelResolver,
  TokenCounter,
} from './ports.js';

/** Narrow dependencies: only what these use cases call. Built in module.ts. */
export interface IntentServiceDeps {
  repo: IntentRepository;
  github: GitHubFactory;
  llm: LlmFactory;
  resolveModel: ModelResolver;
  tokenizer: TokenCounter;
  log: Logger;
}

export interface DeriveOptions {
  /** Re-derive even when the stored intent matches the PR head. */
  force?: boolean;
  /** Live Log of the review run(s) waiting on this derivation. */
  events?: IntentEvents;
  /** Per-call logger (e.g. the request logger); defaults to the module's. */
  log?: Logger;
  /** OpenRouter session id, to group the call with the review. */
  sessionId?: string;
}

export interface EnsureOptions extends Omit<DeriveOptions, 'force'> {
  /** Head SHA the review's diff was loaded for. */
  reviewHeadSha: string;
}

/** What the review executor needs from this module: reuse or derive the intent at review start. */
export type ReviewIntentPort = Pick<IntentService, 'ensureForReview'>;

/** Why a source could not be read (reason text for the source list). */
class SourceTimeout extends Error {}

interface Gathered {
  input: IntentInput;
  sources: IntentSource[];
  /** Everything not read, for confidence and missing_context. */
  unavailable: UnavailableRef[];
  hasDescription: boolean;
  /** Linked issues + spec/plan docs actually read. */
  fetchedContext: number;
  headSha: string;
}

function blank(s: string | null | undefined): boolean {
  return !s || s.trim().length === 0;
}

function reasonOf(err: unknown): string {
  if (err instanceof SourceTimeout) return 'timeout';
  return (err as { status?: number })?.status === 404 ? 'not found' : 'fetch failed';
}

/**
 * Application ring: the PR intent. One derivation = code collects the sources
 * (fresh PR text, linked GitHub issues and same-repo docs, file list with hunk
 * headers; never diff bodies), one cheap structured model call classifies them,
 * code caps the answer and sets the final confidence, then the intent is stored
 * per PR + head SHA. Concurrent derivations of one PR share a single call.
 */
export class IntentService {
  /** Derivations in progress, by PR id (single-flight). */
  private readonly inFlight = new Map<string, Promise<PrIntentRecord>>();

  constructor(private readonly deps: IntentServiceDeps) {}

  async get(workspaceId: string, prId: string): Promise<PrIntentResponse> {
    const pull = await this.requirePull(workspaceId, prId);
    const intent = await this.deps.repo.get(workspaceId, prId);
    return {
      intent,
      stale: intent ? isStale(intent.head_sha, pull.headSha) : false,
      current_head_sha: pull.headSha,
    };
  }

  /** Same head SHA and no `force` → the stored intent, no model call. */
  async derive(workspaceId: string, prId: string, opts: DeriveOptions = {}): Promise<PrIntentResponse> {
    const pull = await this.requirePull(workspaceId, prId);
    if (!opts.force) {
      const stored = await this.deps.repo.get(workspaceId, prId);
      if (stored && !isStale(stored.head_sha, pull.headSha)) {
        return { intent: stored, stale: false, current_head_sha: pull.headSha };
      }
    }
    const record = await this.singleFlight(workspaceId, pull, opts);
    // The derivation may have refreshed the PR's head SHA from GitHub.
    const current = (await this.deps.repo.findPull(workspaceId, prId))?.headSha ?? pull.headSha;
    return { intent: record, stale: isStale(record.head_sha, current), current_head_sha: current };
  }

  /**
   * Review start: the stored intent (even when stale), else a new derivation.
   * Throws when no intent can be derived; the caller reviews without one.
   */
  async ensureForReview(workspaceId: string, prId: string, opts: EnsureOptions): Promise<ReviewIntentContext> {
    const pull = await this.requirePull(workspaceId, prId);
    const stored = await this.deps.repo.get(workspaceId, prId);
    if (stored) return { record: stored, stale: isStale(stored.head_sha, opts.reviewHeadSha), reused: true };
    const record = await this.singleFlight(workspaceId, pull, opts);
    return { record, stale: isStale(record.head_sha, opts.reviewHeadSha), reused: false };
  }

  // -------------------------------------------------------------- internals

  private async requirePull(workspaceId: string, prId: string): Promise<IntentPull> {
    const pull = await this.deps.repo.findPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    return pull;
  }

  private singleFlight(workspaceId: string, pull: IntentPull, opts: DeriveOptions): Promise<PrIntentRecord> {
    const running = this.inFlight.get(pull.id);
    if (running) return running;
    const p = this.runDerivation(workspaceId, pull, opts).finally(() => this.inFlight.delete(pull.id));
    this.inFlight.set(pull.id, p);
    return p;
  }

  private async runDerivation(workspaceId: string, pull: IntentPull, opts: DeriveOptions): Promise<PrIntentRecord> {
    const log = opts.log ?? this.deps.log;
    // Model and key first: without them there is nothing to fetch for.
    const { provider, model } = await this.deps.resolveModel(workspaceId);
    const llm = await this.deps.llm(provider);
    const g = await this.gather(workspaceId, pull, Date.now() + TOTAL_FETCH_BUDGET_MS);

    const callStart = Date.now();
    let result;
    try {
      result = await classifyIntent({
        llm,
        model,
        input: g.input,
        requireParameters: true,
        ...(opts.sessionId ? { sessionId: opts.sessionId } : {}),
      });
    } catch (err) {
      log.warn(
        { call: 'intent_classifier', prId: pull.id, provider, model, err: (err as Error).name },
        'intent: classifier call failed',
      );
      throw new ExternalServiceError(
        `The intent model (${provider}/${model}) did not return a valid answer. Try again or pick another model in Settings → Feature Models.`,
        { provider, model },
      );
    }
    const durationMs = Date.now() - callStart;

    const capped = capIntent(result.data);
    const confidence = finalConfidence(capped.confidence, {
      hasDescription: g.hasDescription,
      fetchedContext: g.fetchedContext,
      unavailable: g.unavailable.length,
    });
    const filesChars = result.parts.find((p) => p.name === 'files')?.chars;
    const sources = g.sources.map((s) =>
      s.kind === 'files' && filesChars !== undefined ? { ...s, chars: filesChars } : s,
    );
    const promptTokens = this.deps.tokenizer.count(
      buildIntentPrompt(g.input).messages.map((m) => m.content).join('\n'),
    );
    const trace: IntentCallTrace = {
      call: 'intent_classifier',
      provider,
      model: result.model,
      parts: partsWithTokens(result.parts, promptTokens),
      tokens_in: result.tokensIn,
      tokens_out: result.tokensOut,
      cost_usd: result.costUsd,
      attempts: result.attempts,
      duration_ms: durationMs,
      sources: traceSources(sources),
      confidence,
    };

    const record = await this.deps.repo.upsert(workspaceId, {
      prId: pull.id,
      headSha: g.headSha,
      summary: capped.summary,
      inScope: capped.in_scope,
      outOfScope: capped.out_of_scope,
      confidence,
      sources,
      missingContext: mergeMissingContext(capped.missing_context, g.unavailable),
      provider,
      model: result.model,
      trace,
    });
    if (!record) throw new NotFoundError('Pull request not found');

    log.info({ prId: pull.id, ...trace }, 'intent: classifier call');
    opts.events?.tool(classifierLogLine(trace));
    return record;
  }

  /**
   * Collect the classifier input. Fresh PR text from GitHub (the DB body may be
   * stale; offline → the DB copy, description marked unavailable). Only GitHub
   * is fetched, through the client; every other link is listed, never fetched.
   */
  private async gather(workspaceId: string, pull: IntentPull, deadline: number): Promise<Gathered> {
    const repo: RepoCoords = { owner: pull.owner, name: pull.name };
    const gh = await this.deps.github().catch(() => null);
    const detail: PrDetail | null = gh
      ? await this.bounded(() => gh.getPullRequest(repo, pull.number), deadline).catch(() => null)
      : null;

    const title = detail?.title ?? pull.title;
    const body = detail ? (detail.body ?? null) : pull.body;
    const headSha = detail?.head_sha ?? pull.headSha;
    if (detail && (body !== pull.body || headSha !== pull.headSha)) {
      await this.deps.repo.syncPullSnapshot(workspaceId, pull.id, { body, headSha });
    }

    const sources: IntentSource[] = [];
    const unavailable: UnavailableRef[] = [];
    const markUnavailable = (u: UnavailableRef) => {
      if (unavailable.length < MAX_UNAVAILABLE_SOURCES) unavailable.push({ ...u, ref: sanitizeRef(u.ref) });
    };

    // Description.
    const descRef = `#${pull.number}`;
    const hasDescription = !blank(body);
    const descChars = hasDescription ? Math.min(body!.length, LIMITS.descriptionChars) : 0;
    if (!detail) {
      sources.push({ kind: 'description', ref: descRef, status: 'unavailable', chars: descChars, reason: 'offline' });
      markUnavailable({ kind: 'description', ref: descRef, reason: 'offline, local copy used' });
    } else {
      sources.push({
        kind: 'description',
        ref: descRef,
        status: !hasDescription ? 'empty' : body!.length > LIMITS.descriptionChars ? 'truncated' : 'fetched',
        chars: descChars,
      });
    }

    const online = detail ? gh : null;
    const issues = await this.gatherIssues(online, repo, pull.number, body, deadline, sources, markUnavailable);
    const docs = await this.gatherDocs(online, repo, headSha, body, deadline, sources, markUnavailable);

    // Files: paths, counts, hunk headers only.
    const files: IntentPullFile[] = detail
      ? detail.files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions, patch: f.patch ?? null }))
      : await this.deps.repo.listFiles(workspaceId, pull.id);
    sources.push({
      kind: 'files',
      ref: `${files.length} file(s)`,
      status: files.length === 0 ? 'empty' : files.length > LIMITS.files ? 'truncated' : 'fetched',
    });

    // Unavailable sources go last in the list; the description one stays in place.
    for (const u of unavailable) {
      if (u.kind === 'description') continue;
      sources.push({ kind: u.kind, ref: u.ref, status: 'unavailable', reason: u.reason });
    }

    return {
      input: {
        title,
        description: body,
        linkedIssues: issues,
        docs,
        files: files.slice(0, LIMITS.files).map((f) => ({
          path: f.path,
          additions: f.additions,
          deletions: f.deletions,
          hunkHeaders: hunkHeadersFromPatch(f.patch),
        })),
        totalFiles: files.length,
        unavailable: unavailable
          .filter((u) => u.kind !== 'description')
          .map((u) => ({ kind: u.kind, ref: u.ref, reason: u.reason })),
      },
      sources,
      unavailable,
      hasDescription,
      fetchedContext: issues.length + docs.length,
      headSha,
    };
  }

  /** Closing issues (GraphQL), then keyword refs and issue/PR URLs from the body; ≤ LIMITS.issues. */
  private async gatherIssues(
    gh: IntentGitHub | null,
    repo: RepoCoords,
    prNumber: number,
    body: string | null,
    deadline: number,
    sources: IntentSource[],
    markUnavailable: (u: UnavailableRef) => void,
  ): Promise<IntentIssueInput[]> {
    const out: IntentIssueInput[] = [];
    const seen = new Set<string>();
    const add = (ref: string, title: string, issueBody: string | null) => {
      const text = `${ref}: ${title}\n\n${issueBody ?? ''}`;
      out.push({ ref, title, body: issueBody ?? '' });
      sources.push({
        kind: 'linked_issue',
        ref,
        status: blank(title) && blank(issueBody) ? 'empty' : text.length > LIMITS.issueChars ? 'truncated' : 'fetched',
        chars: Math.min(text.length, LIMITS.issueChars),
      });
    };
    if (gh) {
      const closing = await this.bounded(() => gh.getClosingIssues(repo, prNumber), deadline).catch(() => []);
      for (const c of closing) {
        if (out.length >= LIMITS.issues) break;
        // Closing issues in other repos come back with the user's token too; list them, don't read them.
        if (!sameRepo(repo, c.repo)) {
          const ref = `${c.repo.owner}/${c.repo.name}#${c.number}`;
          if (seen.has(ref.toLowerCase())) continue;
          seen.add(ref.toLowerCase());
          markUnavailable({ kind: 'linked_issue', ref, reason: 'cross-repo link' });
          continue;
        }
        const ref = `#${c.number}`;
        if (seen.has(ref.toLowerCase())) continue;
        seen.add(ref.toLowerCase());
        add(ref, c.title, c.body);
      }
    }
    const links = parseIssueRefs(body, repo, prNumber);
    for (const u of links.unavailable) {
      if (seen.has(u.ref.toLowerCase())) continue;
      seen.add(u.ref.toLowerCase());
      markUnavailable(u);
    }
    let attempted = out.length;
    for (const r of links.refs) {
      if (attempted >= LIMITS.issues) break;
      if (seen.has(r.ref.toLowerCase())) continue;
      seen.add(r.ref.toLowerCase());
      attempted++;
      if (!gh) {
        markUnavailable({ kind: 'linked_issue', ref: r.ref, reason: 'offline' });
        continue;
      }
      try {
        const issue = await this.bounded(() => gh.getIssue(r.repo, r.number), deadline);
        add(r.ref, issue.title, issue.body ?? null);
      } catch (err) {
        markUnavailable({ kind: 'linked_issue', ref: r.ref, reason: reasonOf(err) });
      }
    }
    return out;
  }

  /** Same-repo markdown docs at the linked ref (or the PR head); other links listed as unavailable. */
  private async gatherDocs(
    gh: IntentGitHub | null,
    repo: RepoCoords,
    headSha: string,
    body: string | null,
    deadline: number,
    sources: IntentSource[],
    markUnavailable: (u: UnavailableRef) => void,
  ): Promise<IntentDocInput[]> {
    const links = parseDocLinks(body, repo);
    for (const u of links.unavailable) markUnavailable(u);
    const out: IntentDocInput[] = [];
    let budget: number = LIMITS.docsTotalChars;
    for (const d of links.docs.slice(0, LIMITS.docs)) {
      if (!gh) {
        markUnavailable({ kind: d.kind, ref: d.ref, reason: 'offline' });
        continue;
      }
      if (budget <= 0) break;
      try {
        const file = await this.bounded(
          () => gh.getRepoFile(repo, d.path, d.gitRef ?? headSha, LIMITS.docChars),
          deadline,
        );
        if (!file) {
          markUnavailable({ kind: d.kind, ref: d.ref, reason: 'not found' });
          continue;
        }
        if (blank(file.content)) {
          sources.push({ kind: d.kind, ref: sanitizeRef(d.ref), status: 'empty', chars: 0 });
          continue;
        }
        const chars = Math.min(file.content.length, LIMITS.docChars, budget);
        budget -= chars;
        out.push({ kind: d.kind, ref: sanitizeRef(d.ref), content: file.content });
        sources.push({
          kind: d.kind,
          ref: sanitizeRef(d.ref),
          status: file.truncated || chars < file.content.length ? 'truncated' : 'fetched',
          chars,
        });
      } catch (err) {
        markUnavailable({ kind: d.kind, ref: d.ref, reason: reasonOf(err) });
      }
    }
    return out;
  }

  /** One fetch: at most FETCH_TIMEOUT_MS, and never past the derivation's total budget. */
  private bounded<T>(start: () => Promise<T>, deadline: number): Promise<T> {
    const ms = Math.min(FETCH_TIMEOUT_MS, deadline - Date.now());
    if (ms <= 0) return Promise.reject(new SourceTimeout());
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new SourceTimeout()), ms);
      Promise.resolve()
        .then(start)
        .then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e: unknown) => {
          clearTimeout(timer);
          reject(e);
        },
      );
    });
  }
}
