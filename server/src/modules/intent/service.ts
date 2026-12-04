import type { IntentSource, PrIntentRecord } from '@devdigest/shared';
import { ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import {
  IntentDerivation,
  MAX_DESCRIPTION_CHARS,
  MAX_ISSUE_CHARS,
  MAX_SPEC_CHARS,
  SCHEMA_NAME,
} from './constants.js';
import {
  addedLines,
  buildIntentMessages,
  capText,
  confidenceLevel,
  confidenceScore,
  describeSources,
  evidenceCeiling,
  extractReferences,
  indirectSources,
  inputsHash,
  meaningfulDescription,
  normalizeDerivation,
  sourceCounts,
  specsRead,
  toIntentRecord,
} from './helpers.js';
import type {
  DerivedIntent,
  IntentDeriver,
  IntentProgress,
  IntentPullContext,
  IntentReferences,
  IntentServiceDeps,
  SourceText,
} from './types.js';

/** Progress sink that drops everything (HTTP derive has no Live Log). */
const SILENT: IntentProgress = { info() {}, tool() {}, result() {}, warn() {} };

/**
 * M3 — Intent Layer. Collects the PR's own sources (title, description, linked
 * same-repo issues, spec/plan files at the head SHA, indirect evidence), makes
 * ONE structured call with the cheap `review_intent` model, scores confidence
 * (evidence ceiling ∧ model self-assessment) and stores the result in
 * `pr_intent`. Cached per (head SHA, inputs hash, model).
 */
export class IntentService implements IntentDeriver {
  constructor(private deps: IntentServiceDeps) {}

  /** The stored intent (with `stale`), or null when none was derived yet. */
  async get(workspaceId: string, prId: string): Promise<PrIntentRecord | null> {
    const head = await this.deps.pulls.headSha(workspaceId, prId);
    if (head === undefined) throw new NotFoundError('Pull request not found');
    const row = await this.deps.intents.get(prId);
    return row ? toIntentRecord(row, head) : null;
  }

  /** Derive (or reuse) the intent for the HTTP route; errors propagate. */
  async derive(workspaceId: string, prId: string, opts: { force?: boolean } = {}): Promise<PrIntentRecord> {
    const out = await this.run(workspaceId, prId, opts.force === true, SILENT);
    return out.record;
  }

  /**
   * Derive (or reuse) the intent before a review. NEVER throws: any failure is
   * logged as a warning and the review continues without intent.
   */
  async deriveForReview(
    workspaceId: string,
    prId: string,
    progress: IntentProgress,
  ): Promise<DerivedIntent | null> {
    try {
      return await this.run(workspaceId, prId, false, progress);
    } catch (err) {
      const msg = (err as Error).message;
      progress.warn(`Intent unavailable — continuing without it (${msg})`);
      this.deps.log.warn({ prId, err: msg }, 'intent: unavailable, review continues without it');
      return null;
    }
  }

  private async run(
    workspaceId: string,
    prId: string,
    force: boolean,
    progress: IntentProgress,
  ): Promise<DerivedIntent> {
    const t0 = Date.now();
    const ctx = await this.deps.pulls.load(workspaceId, prId);
    if (!ctx) throw new NotFoundError('Pull request not found');
    const { pull, repo } = ctx;

    const refs = extractReferences({
      title: pull.title,
      branch: pull.branch,
      body: pull.body,
      owner: repo.ref.owner,
      name: repo.ref.name,
      prNumber: pull.number,
    });
    const choice = await this.deps.modelChoice(workspaceId);
    const hash = inputsHash({
      title: pull.title,
      body: pull.body,
      branch: pull.branch,
      headSha: pull.headSha,
      model: choice.model,
      refs,
    });

    // The hash covers refs, not fetched contents, so the cache is checked
    // BEFORE any GitHub/git read — a hit costs no external calls.
    const cached = await this.deps.intents.get(prId);
    if (
      !force &&
      cached &&
      cached.headSha === pull.headSha &&
      cached.inputsHash === hash &&
      cached.model === choice.model
    ) {
      const record = toIntentRecord(cached, pull.headSha);
      progress.info(`Intent reused from cache (head ${pull.headSha.slice(0, 7)}, ${cached.provider}/${cached.model})`);
      progress.result(this.summary(record));
      this.deps.log.info(
        { prId, provider: cached.provider, model: cached.model, cached: true, confidence: cached.confidence, durationMs: Date.now() - t0 },
        'intent: reused from cache',
      );
      return { record, specsRead: specsRead(cached.sources) };
    }

    const { sources, texts } = await this.collect(ctx, refs);
    progress.info(`Intent sources: ${describeSources(sources)}`);

    const llm = await this.deps.llm(choice.provider);
    progress.tool(`Classifying intent with ${choice.provider}/${choice.model}`);
    // No temperature: Claude Haiku 5.5 (the default) rejects sampling params.
    const res = await llm.completeStructured({
      model: choice.model,
      schema: IntentDerivation,
      schemaName: SCHEMA_NAME,
      messages: buildIntentMessages(ctx, texts),
      maxRetries: 1,
    });
    const out = normalizeDerivation(res.data);
    if (!out.intent) throw new ExternalServiceError('Classifier returned an empty intent');

    const score = confidenceScore(evidenceCeiling(sources), res.data.self_confidence);
    const level = confidenceLevel(score);
    const row = await this.deps.intents.upsert({
      prId,
      intent: out.intent,
      inScope: out.inScope,
      outOfScope: out.outOfScope,
      riskAreas: out.riskAreas,
      sources,
      confidence: level,
      confidenceScore: score,
      headSha: pull.headSha,
      inputsHash: hash,
      provider: choice.provider,
      model: choice.model,
      tokensIn: res.tokensIn,
      tokensOut: res.tokensOut,
      costUsd: res.costUsd,
    });
    const record = toIntentRecord(row, pull.headSha);
    progress.info(
      `Intent model call: ${choice.provider}/${choice.model} · ${res.tokensIn}/${res.tokensOut} tokens · ${
        res.costUsd == null ? 'cost unknown' : `$${res.costUsd.toFixed(4)}`
      }`,
    );
    progress.result(this.summary(record));
    this.deps.log.info(
      {
        prId,
        provider: choice.provider,
        model: choice.model,
        tokensIn: res.tokensIn,
        tokensOut: res.tokensOut,
        costUsd: res.costUsd,
        confidence: level,
        cached: false,
        sourceCounts: sourceCounts(sources),
        durationMs: Date.now() - t0,
      },
      'intent: derived',
    );
    return { record, specsRead: specsRead(sources) };
  }

  private summary(r: PrIntentRecord): string {
    const via = (r.sources ?? [])
      .filter((s) => s.status === 'used' || s.status === 'truncated')
      .map((s) => (s.kind === 'issue' || s.kind === 'spec' || s.kind === 'plan' ? `${s.kind} ${s.ref}` : s.kind))
      .join(', ');
    const score = r.confidence_score != null ? ` (${r.confidence_score.toFixed(2)})` : '';
    return `Intent: ${r.confidence ?? 'unknown'}${score} via ${via || 'nothing'}`;
  }

  /**
   * Read every source, in priority order (spec/plan > issue > description >
   * title > indirect). Returns the source list (with statuses) and the texts
   * for the prompt.
   */
  private async collect(
    ctx: IntentPullContext,
    refs: IntentReferences,
  ): Promise<{ sources: IntentSource[]; texts: SourceText[] }> {
    const { pull, repo } = ctx;
    const sources: IntentSource[] = [];
    const texts: SourceText[] = [];

    const specs = await Promise.all(
      refs.specs.map(async (s) => {
        try {
          const raw = await this.deps.readFileAt(repo.ref, pull.headSha, s.path);
          if (!raw.trim()) throw new Error('empty');
          const { text, truncated } = capText(raw, MAX_SPEC_CHARS);
          return { ...s, text, status: truncated ? ('truncated' as const) : ('used' as const), note: null };
        } catch {
          // Not readable at head (shallow clone, not fetched): if the PR itself
          // changes the file, its added lines are the best partial copy.
          const changed = ctx.files.find((f) => f.path === s.path);
          const added = addedLines(changed?.patch).join('\n');
          if (added.trim()) {
            return { ...s, text: capText(added, MAX_SPEC_CHARS).text, status: 'truncated' as const, note: 'added lines from the diff' };
          }
          return { ...s, text: '', status: 'unreachable' as const, note: null };
        }
      }),
    );
    for (const s of specs) {
      sources.push({ kind: s.kind, ref: s.path, status: s.status, ...(s.note ? { note: s.note } : {}) });
      if (s.text) texts.push({ kind: s.kind, ref: s.path, text: s.text });
    }

    const issues = await Promise.all(
      refs.issues.map(async (n) => {
        try {
          const issue = await this.deps.issue(repo.ref, n);
          const full = `${issue.title}\n\n${issue.body ?? ''}`.trim();
          const { text, truncated } = capText(full, MAX_ISSUE_CHARS);
          return { n, text, status: truncated ? ('truncated' as const) : ('used' as const) };
        } catch {
          return { n, text: '', status: 'unreachable' as const };
        }
      }),
    );
    for (const i of issues) {
      sources.push({ kind: 'issue', ref: `#${i.n}`, status: i.status });
      if (i.text) texts.push({ kind: 'issue', ref: `#${i.n}`, text: i.text });
    }

    const description = meaningfulDescription(pull.body);
    if (description) {
      const { text, truncated } = capText(description, MAX_DESCRIPTION_CHARS);
      sources.push({ kind: 'description', ref: 'body', status: truncated ? 'truncated' : 'used' });
      texts.push({ kind: 'description', ref: 'body', text });
    }

    sources.push({ kind: 'title', ref: 'title', status: 'used' });
    texts.push({ kind: 'title', ref: 'title', text: pull.title });

    for (const ind of indirectSources(ctx)) {
      sources.push({ kind: ind.kind, ref: ind.ref, status: 'used' });
      texts.push(ind);
    }

    sources.push(...refs.notFetched);
    return { sources, texts };
  }
}
