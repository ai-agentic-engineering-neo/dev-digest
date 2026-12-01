import type {
  GitHubClient,
  IntentSource,
  IntentTraceInfo,
  LLMProvider,
  PrIntentRecord,
  PrIntentResponse,
} from '@devdigest/shared';
import {
  classifyIntent,
  evidenceLevel,
  finalConfidence,
  INTENT_PROMPT_VERSION,
  isNonTrivialBody,
  type IntentPromptInput,
  type IntentSourceText,
} from '@devdigest/reviewer-core';
import { AppError, ConfigError, NotFoundError } from '../../platform/errors.js';
import {
  MAX_BODY_CHARS,
  MAX_COMMITS,
  MAX_COMMIT_CHARS,
  MAX_DOC_CHARS,
  MAX_FILE_PATHS,
} from './constants.js';
import {
  addedFileFromDiff,
  applySourceBudget,
  extractDocRefs,
  extractIssueRefs,
  intentInputHash,
  redactUrlForLog,
} from './helpers.js';
import type { DocUrlFetcher, IntentStore, RepoDocReader, StoredPrIntent } from './ports.js';

/**
 * Intent Layer service: derives WHY a PR exists from its title, description,
 * linked issues, linked docs and indirect signals (commits, branch, files),
 * caches the result per (PR, head sha, input hash) and exposes it as a record.
 *
 * Every external source is best-effort: a missing token, clone or URL marks
 * that source `failed`/`skipped` and the derivation continues. Only a missing
 * PR, a missing LLM key or a classifier failure surface as errors.
 */

export interface IntentLogger {
  info(msg: string): void;
}

export interface IntentServiceDeps {
  store: IntentStore;
  github: () => Promise<Pick<GitHubClient, 'getIssue'>>;
  docReader: RepoDocReader;
  urlFetcher: DocUrlFetcher;
  /** Workspace `intent_url_allowlist` (already defaulted to []). */
  allowlist: (workspaceId: string) => Promise<string[]>;
  /** Resolves the cheap classifier model; throws ConfigError when no key exists. */
  classifier: (workspaceId: string) => Promise<{ llm: LLMProvider; provider: string; model: string }>;
  classify?: typeof classifyIntent;
  now?: () => Date;
}

export interface EnsureIntentOptions {
  /** Skip the cache and re-derive (Regenerate). */
  force?: boolean;
  /** Already-loaded diff: lets a doc the PR adds be read straight from it. */
  diff?: { raw: string };
  log?: IntentLogger;
}

export interface IntentResult {
  record: PrIntentRecord;
  prompt: IntentPromptInput;
  trace: IntentTraceInfo;
  cached: boolean;
}

const DOC_MAX_BYTES = MAX_DOC_CHARS * 4;
const ISSUE_BODY_CHARS = 4000;
const LINKED_KINDS = new Set<IntentSource['kind']>(['issue', 'repo_doc', 'url']);

export class IntentService {
  private readonly inflight = new Map<string, Promise<IntentResult>>();

  constructor(private readonly deps: IntentServiceDeps) {}

  /** The stored intent (`null` until a review run or Generate derives it). */
  async get(workspaceId: string, prId: string): Promise<PrIntentResponse> {
    const pull = await this.deps.store.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const stored = await this.deps.store.getIntent(prId);
    return { intent: stored ? this.toRecord(prId, stored, pull.headSha) : null };
  }

  /** Re-derive now, ignoring the cache. */
  async regenerate(workspaceId: string, prId: string): Promise<PrIntentResponse> {
    const res = await this.ensure(workspaceId, prId, { force: true });
    return { intent: res.record };
  }

  /** Cached intent when (head sha, input hash) match, else derive + store. */
  ensure(workspaceId: string, prId: string, opts: EnsureIntentOptions = {}): Promise<IntentResult> {
    const key = `${workspaceId}:${prId}`;
    const running = this.inflight.get(key);
    if (running) return running;
    const p = this.compute(workspaceId, prId, opts).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  // ---- internals ----------------------------------------------------------

  private async compute(workspaceId: string, prId: string, opts: EnsureIntentOptions): Promise<IntentResult> {
    const { store, now = () => new Date() } = this.deps;
    const log = opts.log;

    const pull = await store.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const repo = await store.getRepo(workspaceId, pull.repoId);
    if (!repo) throw new NotFoundError('Repo not found');

    const [files, commits, allowlist, stored] = await Promise.all([
      store.getPrFiles(prId),
      store.getPrCommits(prId),
      this.deps.allowlist(workspaceId),
      store.getIntent(prId),
    ]);

    let model: { llm: LLMProvider; provider: string; model: string };
    try {
      model = await this.deps.classifier(workspaceId);
    } catch (err) {
      if (err instanceof ConfigError) throw new AppError('intent_llm_unavailable', err.message, 400);
      throw err;
    }

    const body = (pull.body ?? '').slice(0, MAX_BODY_CHARS);
    const commitMsgs = commits.slice(0, MAX_COMMITS).map((c) => c.message.slice(0, MAX_COMMIT_CHARS));
    const filePaths = files.slice(0, MAX_FILE_PATHS).map((f) => f.path);
    const inputHash = intentInputHash({
      title: pull.title,
      body,
      branch: pull.branch,
      commits: commitMsgs,
      files: filePaths,
      provider: model.provider,
      model: model.model,
      allowlist,
      promptVersion: INTENT_PROMPT_VERSION,
    });

    if (!opts.force && stored && stored.head_sha === pull.headSha && stored.input_hash === inputHash) {
      log?.info(`Intent: cached for ${pull.headSha.slice(0, 7)} (${stored.evidence_level ?? 'unknown'} evidence)`);
      return {
        record: this.toRecord(prId, stored, pull.headSha),
        prompt: this.toPrompt(stored),
        trace: this.toTrace(stored, true, null, null),
        cached: true,
      };
    }

    log?.info('Deriving PR intent…');
    const sources: IntentSource[] = [];
    const texts: IntentSourceText[] = [];
    const repoRef = { owner: repo.owner, name: repo.name };

    // ---- linked sources (best-effort, in parallel) -------------------------
    const issueRefs = extractIssueRefs({
      title: pull.title,
      body,
      owner: repo.owner,
      repo: repo.name,
      ownNumber: pull.number,
    });
    const docRefs = extractDocRefs({
      title: pull.title,
      body,
      owner: repo.owner,
      repo: repo.name,
      branch: pull.branch,
      base: pull.base,
      ...(repo.defaultBranch ? { defaultBranch: repo.defaultBranch } : {}),
      headSha: pull.headSha,
    });

    let ghClient: Pick<GitHubClient, 'getIssue'> | null = null;
    if (issueRefs.length > 0) {
      try {
        ghClient = await this.deps.github();
      } catch {
        ghClient = null;
      }
    }

    const issueResults = await Promise.all(
      issueRefs.map(async (r) => {
        const ref = `${r.owner}/${r.repo}#${r.number}`;
        if (!ghClient) {
          return { src: this.source('issue', ref, null, 'skipped', 'github_unavailable', r.direct) };
        }
        try {
          const issue = await ghClient.getIssue({ owner: r.owner, name: r.repo }, r.number);
          const text = `#${issue.number} ${issue.title}\n${(issue.body ?? '').slice(0, ISSUE_BODY_CHARS)}`;
          return {
            src: this.source('issue', ref, issue.title, 'used', null, r.direct),
            text: { kind: 'issue', label: ref, text } satisfies IntentSourceText,
          };
        } catch {
          return { src: this.source('issue', ref, null, 'failed', 'fetch_failed', r.direct) };
        }
      }),
    );

    const docResults = await Promise.all(
      docRefs.map(async (d) => {
        if (d.kind === 'repo_doc') {
          const added = opts.diff ? addedFileFromDiff(opts.diff, d.path) : null;
          const read =
            added !== null
              ? { text: added, ref: 'head' as const }
              : await this.deps.docReader
                  .readDoc(repoRef, pull.headSha, pull.number, d.path, DOC_MAX_BYTES)
                  .catch(() => null);
          if (!read) {
            return { src: this.source('repo_doc', d.path, null, 'failed', 'not_found', !!d.direct) };
          }
          const reason = read.ref === 'default-branch' ? 'read_from_default_branch' : null;
          return {
            src: this.source('repo_doc', d.path, null, 'used', reason, !!d.direct),
            doc: { kind: 'repo_doc', label: d.path, content: read.text },
          };
        }
        const ref = redactUrlForLog(d.url);
        const res = await this.deps.urlFetcher.fetchText(d.url, allowlist).catch(() => null);
        if (!res || !res.ok) {
          const reason = res && !res.ok ? res.reason : 'fetch_failed';
          const status = reason === 'host_not_allowed' ? 'skipped' : 'failed';
          return { src: this.source('url', ref, null, status, reason, true) };
        }
        return {
          src: this.source('url', redactUrlForLog(res.finalUrl), null, 'used', null, true),
          doc: { kind: 'url', label: redactUrlForLog(res.finalUrl), content: res.text },
        };
      }),
    );

    // Precedence for the classifier: docs > linked issues > description > title > indirect.
    const budgeted = applySourceBudget(
      docResults.flatMap((r) => ('doc' in r && r.doc ? [r.doc] : [])),
    );
    for (const d of budgeted) texts.push({ kind: d.kind, label: d.label, text: d.content });
    for (const r of issueResults) if ('text' in r && r.text) texts.push(r.text);
    for (const r of docResults) sources.push(r.src);
    for (const r of issueResults) sources.push(r.src);

    // ---- direct + indirect signals -----------------------------------------
    const hasBody = body.trim() !== '';
    if (hasBody) texts.push({ kind: 'description', label: 'PR description', text: body });
    sources.push(
      this.source('description', 'PR description', null, hasBody ? 'used' : 'skipped', hasBody ? null : 'empty', false),
    );
    texts.push({ kind: 'title', label: 'PR title', text: pull.title });
    sources.push(this.source('title', 'PR title', pull.title, 'used', null, false));
    if (commitMsgs.length > 0) {
      texts.push({ kind: 'commits', label: `${commitMsgs.length} commit message(s)`, text: commitMsgs.join('\n') });
    }
    sources.push(
      this.source('commits', `${commitMsgs.length} commit(s)`, null, commitMsgs.length > 0 ? 'used' : 'skipped', commitMsgs.length > 0 ? null : 'none', false),
    );
    texts.push({ kind: 'branch', label: 'branch name', text: pull.branch });
    sources.push(this.source('branch', pull.branch, null, 'used', null, false));
    if (files.length > 0) {
      const lines = files.slice(0, MAX_FILE_PATHS).map((f) => `${f.path} (+${f.additions} -${f.deletions})`);
      texts.push({ kind: 'files', label: `${files.length} changed file(s)`, text: lines.join('\n') });
    }
    sources.push(
      this.source('files', `${files.length} file(s)`, null, files.length > 0 ? 'used' : 'skipped', files.length > 0 ? null : 'none', false),
    );

    // URL origin+path only; never fetched content.
    const used = sources.filter((s) => s.status === 'used').map((s) => `${s.kind}:${s.ref}`);
    log?.info(`Intent sources: ${used.join(', ') || 'none'}`);

    // ---- classify ------------------------------------------------------------
    log?.info(`Intent classifier ${model.provider}/${model.model}…`);
    let res: Awaited<ReturnType<typeof classifyIntent>>;
    try {
      res = await (this.deps.classify ?? classifyIntent)({
        llm: model.llm,
        model: model.model,
        sources: texts,
        sessionId: `intent:${prId}`,
      });
    } catch (err) {
      throw new AppError('intent_failed', `Intent classifier failed: ${(err as Error).message}`, 502);
    }

    const linked = sources.filter((s) => LINKED_KINDS.has(s.kind));
    const level = evidenceLevel({
      bodyNonTrivial: isNonTrivialBody(body),
      linkedOk: linked.filter((s) => s.status === 'used').length,
      linkedFailed: linked.filter((s) => s.status === 'failed' && s.direct).length,
    });

    const next: StoredPrIntent = {
      intent: res.intent.intent,
      in_scope: res.intent.in_scope,
      out_of_scope: res.intent.out_of_scope,
      risk_areas: res.intent.risk_areas,
      head_sha: pull.headSha,
      input_hash: inputHash,
      evidence_level: level,
      model_confidence: res.intent.confidence,
      sources,
      provider: model.provider,
      model: model.model,
      cost_usd: res.costUsd,
      generated_at: now(),
    };
    await store.upsertIntent(prId, next);

    const conf = finalConfidence(res.intent.confidence, level);
    log?.info(
      `Intent ready — ${level} evidence, confidence ${conf.toFixed(2)}, ${next.risk_areas.length} risk area(s), ` +
        `${res.tokensIn}→${res.tokensOut} tok` +
        (res.costUsd !== null ? `, $${res.costUsd.toFixed(4)}` : ''),
    );

    return {
      record: this.toRecord(prId, next, pull.headSha),
      prompt: this.toPrompt(next),
      trace: this.toTrace(next, false, res.tokensIn, res.tokensOut),
      cached: false,
    };
  }

  private source(
    kind: IntentSource['kind'],
    ref: string,
    title: string | null,
    status: IntentSource['status'],
    reason: string | null,
    direct: boolean,
  ): IntentSource {
    return { kind, ref, title, status, reason, direct };
  }

  private toRecord(prId: string, s: StoredPrIntent, headSha: string): PrIntentRecord {
    const level = s.evidence_level;
    return {
      pr_id: prId,
      intent: s.intent,
      in_scope: s.in_scope,
      out_of_scope: s.out_of_scope,
      head_sha: s.head_sha,
      stale: s.head_sha !== headSha,
      risk_areas: s.risk_areas,
      evidence_level: level,
      model_confidence: s.model_confidence,
      confidence: level && s.model_confidence !== null ? finalConfidence(s.model_confidence, level) : null,
      sources: s.sources,
      provider: s.provider,
      model: s.model,
      cost_usd: s.cost_usd,
      generated_at: s.generated_at ? s.generated_at.toISOString() : null,
    };
  }

  private toPrompt(s: StoredPrIntent): IntentPromptInput {
    return {
      intent: s.intent,
      in_scope: s.in_scope,
      out_of_scope: s.out_of_scope,
      risk_areas: s.risk_areas,
      evidence_level: s.evidence_level ?? 'low',
    };
  }

  private toTrace(
    s: StoredPrIntent,
    cached: boolean,
    tokensIn: number | null,
    tokensOut: number | null,
  ): IntentTraceInfo {
    const level = s.evidence_level ?? 'low';
    return {
      cached,
      provider: s.provider,
      model: s.model,
      evidence_level: level,
      confidence: s.model_confidence !== null ? finalConfidence(s.model_confidence, level) : null,
      cost_usd: s.cost_usd,
      tokens_in: tokensIn,
      tokens_out: tokensOut,
      sources: s.sources,
    };
  }
}
