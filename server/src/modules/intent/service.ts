import type {
  FeatureModelChoice,
  GitHubClient,
  IntentSource,
  LLMProvider,
  PrIntentRecord,
  Provider,
  RepoRef,
  UnifiedDiff,
} from '@devdigest/shared';
import {
  INTENT_PROMPT_VERSION,
  deriveIntent,
  type IntentInput,
} from '@devdigest/reviewer-core';
import { AppError, ExternalServiceError } from '../../platform/errors.js';
import {
  INTENT_MAX_RETRIES,
  INTENT_TIMEOUT_MS,
  MAX_DOC_BYTES,
  MAX_SKIPPED_LINKS_REPORTED,
  MAX_SYMBOL_LOOKUP_FILES,
} from './constants.js';
import {
  branchIssueNumber,
  extractClosingRefs,
  extractDocLinks,
  extractExternalTickets,
  extractIssueMentions,
  orderTickets,
  stripNonProse,
} from './domain/refs.js';
import {
  firstLine,
  isIntentStale,
  patchesToDiffText,
  selectChangedSymbols,
  summarizeSourcesForLog,
  toPrIntentRecord,
} from './helpers.js';
import type { IntentStore, PrSnapshotReader } from './ports.js';
import type { EnsureResult, IntentLogger, SymbolCandidate, TicketRef } from './types.js';

export interface IntentServiceDeps {
  store: IntentStore;
  prs: PrSnapshotReader;
  github: () => Promise<GitHubClient>;
  llm: (provider: Provider) => Promise<LLMProvider>;
  resolveModel: (workspaceId: string) => Promise<FeatureModelChoice>;
  symbols: (repoId: string, paths: string[]) => Promise<SymbolCandidate[]>;
  log: IntentLogger;
  now?: () => number;
}

const TICKET_KIND = {
  closing: 'closing_issue',
  linked: 'linked_issue',
  branch: 'branch_issue',
} as const;

const errMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const sha7 = (s: string) => s.slice(0, 7);

/**
 * intent use cases: derive a PR's motivation/scope with a cheap model, cache it
 * per head SHA + model + prompt version, and serve it to the PR page and to the
 * review run. Network (GitHub, LLM) happens before the single upsert; no
 * transaction is needed.
 */
export class IntentService {
  constructor(private readonly deps: IntentServiceDeps) {}

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  /** GET: the stored intent (with a `stale` flag), never a model call. */
  async getForPull(workspaceId: string, prId: string): Promise<{ intent: PrIntentRecord | null }> {
    const { detail } = await this.deps.prs.persistedDetail(workspaceId, prId);
    const choice = await this.deps.resolveModel(workspaceId);
    const stored = await this.deps.store.find(prId);
    if (!stored) return { intent: null };
    const stale = isIntentStale(stored, {
      headSha: detail.head_sha,
      provider: choice.provider,
      model: choice.model,
      promptVersion: INTENT_PROMPT_VERSION,
    });
    return { intent: toPrIntentRecord(stored, stale) };
  }

  /** POST: recompute now, regardless of the cache. */
  async recompute(workspaceId: string, prId: string): Promise<{ intent: PrIntentRecord }> {
    const record = await this.compute(workspaceId, prId, null);
    return { intent: record };
  }

  /** Review run: reuse the cached intent for this head/model, else compute it once. */
  async ensureForReview(
    workspaceId: string,
    prId: string,
    opts: { diff: UnifiedDiff },
  ): Promise<EnsureResult> {
    const { detail } = await this.deps.prs.persistedDetail(workspaceId, prId);
    const choice = await this.deps.resolveModel(workspaceId);
    const stored = await this.deps.store.find(prId);
    const key = {
      headSha: detail.head_sha,
      provider: choice.provider,
      model: choice.model,
      promptVersion: INTENT_PROMPT_VERSION,
    };
    if (stored && !isIntentStale(stored, key)) {
      this.deps.log.info(
        {
          prId,
          headSha: stored.headSha,
          provider: stored.provider,
          model: stored.model,
          cached: true,
          confidence: stored.confidence,
          inferred: stored.inferred,
        },
        'intent: cached',
      );
      return { record: toPrIntentRecord(stored, false), cached: true };
    }
    const record = await this.compute(workspaceId, prId, opts.diff);
    return { record, cached: false };
  }

  private async compute(
    workspaceId: string,
    prId: string,
    diff: UnifiedDiff | null,
  ): Promise<PrIntentRecord> {
    const t0 = this.now();
    const { detail, repo } = await this.deps.prs.persistedDetail(workspaceId, prId);
    const choice = await this.deps.resolveModel(workspaceId);
    const repoRef: RepoRef = { owner: repo.owner, name: repo.name };
    const sources: IntentSource[] = [];
    const warnings: string[] = [];
    const warn = (msg: string) => {
      warnings.push(msg);
      this.deps.log.warn({ prId, reason: msg }, 'intent: source problem');
    };

    sources.push({ kind: 'title', ref: 'PR title', status: 'used', note: null });
    const body = detail.body?.trim() ?? '';
    if (body.length > 0) {
      sources.push({ kind: 'description', ref: 'PR description', status: 'used', note: null });
    } else {
      sources.push({
        kind: 'description',
        ref: 'PR description',
        status: 'skipped',
        note: 'PR has no description',
      });
    }

    const prose = stripNonProse(`${detail.title}\n${body}`);
    let gh: GitHubClient | null = null;
    try {
      gh = await this.deps.github();
    } catch {
      warn('GitHub not connected — tickets and linked documents were not loaded');
    }

    // ---- Tickets (same repo only, max 3)
    const closing = extractClosingRefs(prose, repoRef);
    if (gh) {
      try {
        closing.push(...(await gh.listClosingIssueNumbers(repoRef, detail.number)));
      } catch (err) {
        warn(`Closing issues lookup failed: ${errMessage(err)}`);
      }
    }
    const tickets = orderTickets(
      [...new Set(closing)],
      extractIssueMentions(prose, repoRef),
      branchIssueNumber(detail.branch),
    );
    const loaded: IntentInput['tickets'] = [];
    for (const tk of tickets) {
      await this.loadTicket(gh, repoRef, tk, loaded, sources, warn);
    }

    for (const key of extractExternalTickets(detail.title, detail.branch, prose)) {
      sources.push({ kind: 'external_ticket', ref: key, status: 'referenced', note: 'content unknown' });
    }

    // ---- Linked plans / specs
    const docs: IntentInput['docs'] = [];
    const links = extractDocLinks(prose, repoRef);
    for (const s of links.skipped.slice(0, MAX_SKIPPED_LINKS_REPORTED)) {
      sources.push({ kind: 'doc', ref: s.link, status: 'skipped', note: s.reason });
      this.deps.log.warn({ prId, reason: s.reason }, 'intent: doc link skipped');
    }
    for (const doc of links.refs) {
      await this.loadDoc(gh, repoRef, detail.head_sha, doc, docs, sources, warn);
    }

    // ---- Code-derived fallbacks
    const commits = detail.commits.map((c) => firstLine(c.message)).filter((m) => m.length > 0);
    sources.push(
      commits.length > 0
        ? { kind: 'commits', ref: `${commits.length} commit(s)`, status: 'used', note: null }
        : { kind: 'commits', ref: 'commits', status: 'skipped', note: 'no commits' },
    );
    sources.push({ kind: 'branch', ref: detail.branch, status: 'used', note: null });
    const diffText = diff?.raw ?? patchesToDiffText(detail.files);
    sources.push(
      diffText.trim().length > 0
        ? { kind: 'diff', ref: 'code changes', status: 'used', note: null }
        : { kind: 'diff', ref: 'code changes', status: 'skipped', note: 'no diff' },
    );
    const files = diff
      ? diff.files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions }))
      : detail.files.map((f) => ({ path: f.path, additions: f.additions, deletions: f.deletions }));

    let changedSymbols: string[] = [];
    try {
      const rows = await this.deps.symbols(
        repo.id,
        files.slice(0, MAX_SYMBOL_LOOKUP_FILES).map((f) => f.path),
      );
      changedSymbols = selectChangedSymbols(rows, diff);
    } catch {
      changedSymbols = [];
    }

    const input: IntentInput = {
      title: detail.title,
      description: body.length > 0 ? body : null,
      branch: detail.branch,
      base: detail.base,
      commits,
      files,
      changedSymbols,
      diffExcerpt: diffText,
      tickets: loaded,
      externalTickets: sources.filter((s) => s.kind === 'external_ticket').map((s) => s.ref),
      docs,
      sources,
    };

    const llm = await this.deps.llm(choice.provider);
    let outcome;
    try {
      outcome = await deriveIntent({
        llm,
        model: choice.model,
        input,
        sessionId: `${repo.owner}/${repo.name}#${detail.number}:intent`,
        timeoutMs: INTENT_TIMEOUT_MS,
        maxRetries: INTENT_MAX_RETRIES,
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new ExternalServiceError(`Intent model call failed: ${errMessage(err)}`);
    }

    const d = outcome.intent;
    const durationMs = Math.max(0, this.now() - t0);
    const saved = await this.deps.store.save({
      prId,
      intent: d.intent,
      inScope: d.in_scope,
      outOfScope: d.out_of_scope,
      headSha: detail.head_sha,
      provider: choice.provider,
      model: choice.model,
      promptVersion: INTENT_PROMPT_VERSION,
      riskAreas: d.risk_areas,
      confidence: d.confidence,
      inferred: d.inferred,
      sources,
      warnings,
      tokensIn: outcome.tokensIn,
      tokensOut: outcome.tokensOut,
      costUsd: outcome.costUsd,
      durationMs,
    });
    this.deps.log.info(
      {
        prId,
        headSha: detail.head_sha,
        provider: choice.provider,
        model: choice.model,
        cached: false,
        tokensIn: outcome.tokensIn,
        tokensOut: outcome.tokensOut,
        costUsd: outcome.costUsd,
        durationMs,
        confidence: d.confidence,
        inferred: d.inferred,
        sources: sources.length,
        warnings: warnings.length,
        used: summarizeSourcesForLog(sources),
      },
      'intent: derived',
    );
    return toPrIntentRecord(saved, false);
  }

  private async loadTicket(
    gh: GitHubClient | null,
    repo: RepoRef,
    tk: TicketRef,
    loaded: IntentInput['tickets'],
    sources: IntentSource[],
    warn: (msg: string) => void,
  ): Promise<void> {
    const kind = TICKET_KIND[tk.strength];
    const ref = `#${tk.number}`;
    if (!gh) {
      sources.push({ kind, ref, status: 'unreachable', note: 'GitHub not connected' });
      return;
    }
    try {
      const issue = await gh.getIssue(repo, tk.number);
      loaded.push({ ref, title: issue.title, body: issue.body ?? null, strength: tk.strength });
      sources.push({ kind, ref, status: 'used', note: null });
    } catch (err) {
      warn(`Issue ${ref} could not be loaded: ${errMessage(err)}`);
      sources.push({ kind, ref, status: 'unreachable', note: 'could not be loaded' });
    }
  }

  private async loadDoc(
    gh: GitHubClient | null,
    repo: RepoRef,
    headSha: string,
    doc: { display: string; candidates: { path: string; ref: string }[] },
    docs: IntentInput['docs'],
    sources: IntentSource[],
    warn: (msg: string) => void,
  ): Promise<void> {
    if (!gh) {
      sources.push({ kind: 'doc', ref: doc.display, status: 'unreachable', note: 'GitHub not connected' });
      return;
    }
    for (const c of doc.candidates) {
      const ref = c.ref === 'head' ? headSha : c.ref;
      try {
        const file = await gh.getFileAtRef(repo, c.path, ref, MAX_DOC_BYTES);
        if (!file) continue;
        docs.push({ path: c.path, content: file.content });
        sources.push({
          kind: 'doc',
          ref: `${c.path}@${sha7(ref)}`,
          status: 'used',
          note: file.truncated ? 'truncated' : null,
        });
        return;
      } catch (err) {
        warn(`Document ${c.path} could not be loaded: ${errMessage(err)}`);
      }
    }
    sources.push({ kind: 'doc', ref: doc.display, status: 'unreachable', note: 'not found' });
  }
}
