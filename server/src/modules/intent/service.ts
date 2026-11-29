import { createHash } from 'node:crypto';
import {
  IntentClassification,
  type IntentSource,
  type IssueRef,
  type PrIntentRecord,
  type PrIntentResponse,
  type Provider,
  type Repo,
} from '@devdigest/shared';
import { ExternalServiceError, NotConfiguredError, NotFoundError } from '../../platform/errors.js';
import {
  CLASSIFY_MAX_RETRIES,
  CLASSIFY_MAX_TOKENS,
  CLASSIFY_TEMPERATURE,
  CLASSIFY_TIMEOUT_MS,
  FAILURE_BACKOFF_MS,
  MAX_DOC_BYTES,
  MAX_DOC_CHARS,
  MAX_INPUT_CHARS,
  MAX_ISSUE_CHARS,
  MAX_ISSUES,
  PROMPT_VERSION,
  SCHEMA_NAME,
} from './constants.js';
import {
  baseSources,
  clampClassification,
  deriveConfidence,
  fitToBudget,
  gatheredSource,
  isStale,
  mergeIssueRefs,
  parseDocLinks,
  parseIssueRefs,
  parseTicketKeys,
  renderClassificationMessages,
  stripBodyNoise,
  type GatheredSource,
} from './domain.js';
import type {
  CloneFileReader,
  FeatureModelResolver,
  GitHubResolver,
  IntentGitHub,
  IntentPull,
  IntentPullSource,
  IntentRepoLookup,
  IntentStore,
  LlmResolver,
  Logger,
  NewIntentRecord,
} from './ports.js';

export interface IntentServiceDeps {
  store: IntentStore;
  pulls: IntentPullSource;
  repos: IntentRepoLookup;
  github: GitHubResolver;
  readClone: CloneFileReader;
  llm: LlmResolver;
  model: FeatureModelResolver;
  /** Clock for the failure backoff; defaults to the system clock. */
  now?: () => Date;
}

/**
 * What the review run gets from the intent step. `record` is whatever is stored
 * after the step: `ready` (use it), `failed` (review without it) or null (no
 * intent at all). `note` explains a skipped or failed step for the run log.
 */
export interface IntentForReview {
  record: PrIntentRecord | null;
  cached: boolean;
  note: string;
}

/** Everything one classification needs, computed once per attempt. */
interface Prepared {
  pull: IntentPull;
  provider: Provider;
  model: string;
  items: GatheredSource[];
  /** Every path the PR changes: what a risk area may cite. */
  changedPaths: ReadonlySet<string>;
  messages: ReturnType<typeof renderClassificationMessages>;
  hash: string;
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function sourceKinds(sources: readonly IntentSource[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sources) out[s.kind] = (out[s.kind] ?? 0) + 1;
  return out;
}

/**
 * M3 Intent Layer. Gathers a PR's sources, classifies them with one call to the
 * `review_intent` feature model per input hash, and stores the latest result.
 * `forReview` never throws: the review must not depend on this step.
 */
export class IntentService {
  private inflight = new Map<string, Promise<IntentForReview>>();

  constructor(private deps: IntentServiceDeps) {}

  /** Stored record + staleness. Makes no LLM and no GitHub call. */
  async get(workspaceId: string, prId: string): Promise<PrIntentResponse> {
    const pull = await this.requirePull(workspaceId, prId);
    const record = await this.deps.store.get(prId);
    return { intent: record ?? null, stale: record ? isStale(record, pull) : false };
  }

  /** The intent step of a review run: reuse, classify once, or give up quietly. */
  async forReview(workspaceId: string, prId: string, log?: Logger): Promise<IntentForReview> {
    let prepared: Prepared | undefined;
    try {
      const pull = await this.deps.pulls.getById(workspaceId, prId);
      if (!pull) return { record: null, cached: false, note: 'pull request not found' };
      prepared = await this.prepare(workspaceId, pull, log);
      const p = prepared;
      const key = `${prId}:${p.hash}`;
      const running = this.inflight.get(key);
      if (running) return await running;
      const work = this.reuseOrClassify(p, log).finally(() => this.inflight.delete(key));
      this.inflight.set(key, work);
      return await work;
    } catch (err) {
      log?.warn({ prId, err: message(err) }, 'intent: step failed');
      const record = prepared && !(err instanceof NotConfiguredError) ? await this.recordFailure(prepared, err) : null;
      return { record, cached: false, note: message(err) };
    }
  }

  /** Always classifies (skips the cache and the failure backoff) and returns the new record. */
  async recompute(workspaceId: string, prId: string, log?: Logger): Promise<PrIntentResponse> {
    const pull = await this.requirePull(workspaceId, prId);
    const prepared = await this.prepare(workspaceId, pull, log);
    try {
      const record = await this.classify(prepared, log);
      return { intent: record, stale: isStale(record, pull) };
    } catch (err) {
      if (err instanceof NotConfiguredError) throw err;
      log?.warn({ prId, err: message(err) }, 'intent: recompute failed');
      await this.recordFailure(prepared, err);
      throw new ExternalServiceError(`Could not derive the PR intent: ${message(err)}`, {
        reason: 'intent_failed',
      });
    }
  }

  // ------------------------------------------------------------ internals

  private async requirePull(workspaceId: string, prId: string): Promise<IntentPull> {
    const pull = await this.deps.pulls.getById(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    return pull;
  }

  private async reuseOrClassify(p: Prepared, log?: Logger): Promise<IntentForReview> {
    const existing = await this.deps.store.get(p.pull.id);
    if (existing && existing.input_hash === p.hash) {
      if (existing.status === 'ready') return { record: existing, cached: true, note: '' };
      const age = (this.deps.now?.() ?? new Date()).getTime() - Date.parse(existing.created_at);
      if (age < FAILURE_BACKOFF_MS) {
        return { record: existing, cached: false, note: existing.error ?? 'previous attempt failed' };
      }
    }
    try {
      return { record: await this.classify(p, log), cached: false, note: '' };
    } catch (err) {
      log?.warn({ prId: p.pull.id, err: message(err) }, 'intent: classification failed');
      if (err instanceof NotConfiguredError) return { record: null, cached: false, note: message(err) };
      return { record: await this.recordFailure(p, err), cached: false, note: message(err) };
    }
  }

  /** One LLM call; stores and returns a `ready` record. Throws on any failure. */
  private async classify(p: Prepared, log?: Logger): Promise<PrIntentRecord> {
    const llm = await this.deps.llm(p.provider);
    const res = await llm.completeStructured({
      model: p.model,
      schema: IntentClassification,
      schemaName: SCHEMA_NAME,
      messages: p.messages,
      temperature: CLASSIFY_TEMPERATURE,
      maxTokens: CLASSIFY_MAX_TOKENS,
      timeoutMs: CLASSIFY_TIMEOUT_MS,
      maxRetries: CLASSIFY_MAX_RETRIES,
    });
    const out = clampClassification(res.data, p.changedPaths);
    const confidence = deriveConfidence(p.items, out.unclear);
    const record = await this.deps.store.save({
      prId: p.pull.id,
      status: 'ready',
      intent: out.intent,
      inScope: out.in_scope,
      outOfScope: out.out_of_scope,
      changeType: out.change_type,
      confidence,
      sources: p.items.map((i) => i.source),
      inputHash: p.hash,
      headSha: p.pull.headSha,
      provider: p.provider,
      model: res.model,
      tokensIn: res.tokensIn,
      tokensOut: res.tokensOut,
      costUsd: res.costUsd,
      error: null,
      riskAreas: out.risk_areas,
    });
    log?.info(
      {
        prId: p.pull.id,
        inputHash: p.hash,
        model: `${p.provider}/${res.model}`,
        tokensIn: res.tokensIn,
        tokensOut: res.tokensOut,
        costUsd: res.costUsd,
        confidence,
        riskAreas: out.risk_areas.length,
        sources: sourceKinds(record.sources),
      },
      'intent: classified',
    );
    return record;
  }

  /**
   * Remember a failure (the card shows it, the backoff reads it). It carries no
   * intent text, so an old one can never reach a prompt. Best effort: a failing
   * store must not turn a skipped step into a failed review.
   */
  private async recordFailure(p: Prepared, err: unknown): Promise<PrIntentRecord | null> {
    const failed: NewIntentRecord = {
      prId: p.pull.id,
      status: 'failed',
      intent: '',
      inScope: [],
      outOfScope: [],
      changeType: 'unknown',
      confidence: 'weak',
      sources: p.items.map((i) => i.source),
      inputHash: p.hash,
      headSha: p.pull.headSha,
      provider: p.provider,
      model: p.model,
      tokensIn: 0,
      tokensOut: 0,
      costUsd: null,
      error: message(err).slice(0, 500),
      riskAreas: [],
    };
    try {
      return await this.deps.store.save(failed);
    } catch {
      return null;
    }
  }

  /** Gather → fit → render → hash. DB reads throw; every GitHub failure degrades to fewer sources. */
  private async prepare(workspaceId: string, pull: IntentPull, log?: Logger): Promise<Prepared> {
    const repo = await this.deps.repos.getById(workspaceId, pull.repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    const choice = await this.deps.model(workspaceId);
    const { items: gathered, changedPaths } = await this.gather(pull, repo, log);
    const items = fitToBudget(gathered, MAX_INPUT_CHARS);
    const messages = renderClassificationMessages(items);
    const user = messages[1]!.content;
    const hash = createHash('sha256')
      .update([PROMPT_VERSION, choice.provider, choice.model, user].join('|'))
      .digest('hex');
    return { pull, provider: choice.provider, model: choice.model, items, changedPaths, messages, hash };
  }

  private async gather(
    pull: IntentPull,
    repo: Repo,
    log?: Logger,
  ): Promise<{ items: GatheredSource[]; changedPaths: ReadonlySet<string> }> {
    const { files, commits } = await this.deps.pulls.filesAndCommits(pull.id);
    const items = baseSources({
      title: pull.title,
      body: pull.body,
      branch: pull.branch,
      commits,
      files,
    });
    if (files.length === 0) log?.info({ prId: pull.id }, 'intent: no stored file list');

    const repoName = { owner: repo.owner, name: repo.name };
    const body = stripBodyNoise(pull.body ?? '');
    let github: IntentGitHub | null = null;
    try {
      github = await this.deps.github();
    } catch {
      github = null; // no token: issues are recorded only, docs come from the clone
    }

    items.push(...(await this.gatherIssues(pull, repoName, body, github, log)));

    for (const key of parseTicketKeys([pull.title, pull.branch, body])) {
      items.push(
        gatheredSource('ticket', key, key, { fetched: false, note: 'content unavailable' }),
      );
    }

    const { docs, external } = parseDocLinks(body, repoName, pull.branch);
    for (const doc of docs) {
      const ref = doc.ref === 'head' ? pull.headSha : doc.ref;
      let text: string | null = null;
      let usedRef = ref;
      let note: string | null = null;
      if (github) {
        try {
          text = await github.getFileContent(repoName, doc.path, ref, MAX_DOC_BYTES);
          if (text === null) note = 'not found, not a text file, or over the size limit';
        } catch (err) {
          note = `could not be fetched: ${message(err)}`.slice(0, 200);
        }
      } else if (repo.clone_path) {
        text = await this.deps.readClone(repo.clone_path, doc.path);
        usedRef = 'clone';
        note = text === null ? 'not found in the clone' : 'read from the clone (default branch)';
      } else {
        note = 'GitHub is not configured and the repository is not cloned';
      }
      const clipped = text === null ? '' : text.slice(0, MAX_DOC_CHARS);
      items.push(
        gatheredSource('doc', doc.path, clipped, {
          url: doc.url,
          ref: usedRef,
          fetched: text !== null,
          note,
        }),
      );
    }

    for (const url of external) {
      items.push(gatheredSource('external_link', url, '', { fetched: false, note: 'not fetched' }));
    }
    return { items, changedPaths: new Set(files.map((f) => f.path)) };
  }

  private async gatherIssues(
    pull: IntentPull,
    repo: { owner: string; name: string },
    body: string,
    github: IntentGitHub | null,
    log?: Logger,
  ): Promise<GatheredSource[]> {
    let closing: IssueRef[] = [];
    let closingNote: string | null = null;
    if (github) {
      try {
        closing = await github.listClosingIssues(repo, pull.number);
      } catch (err) {
        closingNote = 'closing issues unavailable; used references in the description';
        log?.warn({ prId: pull.id, err: message(err) }, 'intent: closing issues unavailable');
      }
    }
    const refs = mergeIssueRefs(closing, parseIssueRefs(body, repo)).slice(0, MAX_ISSUES);
    const out: GatheredSource[] = [];
    for (const ref of refs) {
      // Only the PR's own repository is read: the body is author-controlled, so a
      // ref to another repo (even one of the same owner, possibly private) must not
      // pull that repo's issue text into the prompt with the user's token.
      const sameRepo =
        ref.owner.toLowerCase() === repo.owner.toLowerCase() &&
        ref.name.toLowerCase() === repo.name.toLowerCase();
      const label = sameRepo ? `#${ref.number}` : `${ref.owner}/${ref.name}#${ref.number}`;
      const url = `https://github.com/${ref.owner}/${ref.name}/issues/${ref.number}`;
      const base = { url };
      if (!sameRepo) {
        out.push(gatheredSource('issue', label, '', { ...base, fetched: false, note: 'other repository' }));
        continue;
      }
      if (!github) {
        out.push(gatheredSource('issue', label, '', { ...base, fetched: false, note: 'GitHub is not configured' }));
        continue;
      }
      try {
        const issue = await github.getIssue({ owner: ref.owner, name: ref.name }, ref.number);
        if (issue.is_pull_request) continue;
        const text = (issue.body ?? '').slice(0, MAX_ISSUE_CHARS);
        out.push(
          gatheredSource('issue', `${label} ${issue.title}`, text, {
            ...base,
            fetched: true,
            note: closingNote,
          }),
        );
      } catch (err) {
        out.push(
          gatheredSource('issue', label, '', {
            ...base,
            fetched: false,
            note: `could not be fetched: ${message(err)}`.slice(0, 200),
          }),
        );
      }
    }
    return out;
  }
}
