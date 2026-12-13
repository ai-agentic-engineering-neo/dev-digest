import type { BlastRadius, BriefResponse } from '@devdigest/shared';
import { NotConfiguredError, NotFoundError, UnprocessableError, UpstreamError } from '../../platform/errors.js';
import { classifyFile, latestReviewPerAgent } from '../smart-diff/index.js';
import {
  BRIEF_INPUT_CAPS,
  BRIEF_SCHEMA_NAME,
  BRIEF_TEMPERATURE,
  BRIEF_TIMEOUT_MS,
  MAX_SPECS,
} from './constants.js';
import {
  BriefGeneration,
  buildFacts,
  fitBriefToBudget,
  isStaleBrief,
  missingInputs,
  newSideRanges,
  outputTokenCap,
  rankAttachedDocs,
  toStoredBrief,
  validateBrief,
  type FactFinding,
  type FactSpec,
  type LineRange,
} from './domain.js';
import type {
  BriefAttachmentSource,
  BriefBlastSource,
  BriefDocReader,
  BriefIntentSource,
  BriefPulls,
  BriefReviewSource,
  BriefStore,
  Clock,
  FeatureModelResolver,
  LlmResolver,
  Logger,
  TokenCounter,
} from './ports.js';

const NOT_CONFIGURED_MESSAGE = 'The Risk Brief model has no API key — set it in Settings → Models';

export interface BriefServiceDeps {
  pulls: BriefPulls;
  intent: BriefIntentSource;
  blast: BriefBlastSource;
  reviews: BriefReviewSource;
  attachments: BriefAttachmentSource;
  docs: BriefDocReader;
  store: BriefStore;
  tokens: TokenCounter;
  llm: LlmResolver;
  model: FeatureModelResolver;
  clock: Clock;
}

/**
 * M5 PR Brief: one structured model call over facts that already exist (files and
 * hunk ranges, roles, intent, blast radius, findings, attached specs), checked
 * against the PR's real files and hunks before it is stored. No GitHub access.
 */
export class BriefService {
  private readonly inFlight = new Map<string, Promise<BriefResponse>>();

  constructor(private readonly deps: BriefServiceDeps) {}

  async get(workspaceId: string, prId: string): Promise<BriefResponse> {
    const pull = await this.requirePull(workspaceId, prId);
    const brief = await this.deps.store.get(prId);
    return { brief: brief ?? null, stale: brief ? isStaleBrief(brief, pull.headSha) : false };
  }

  generate(workspaceId: string, prId: string, log?: Logger): Promise<BriefResponse> {
    const key = `${workspaceId}:${prId}`;
    const running = this.inFlight.get(key);
    if (running) return running;
    const run = this.run(workspaceId, prId, log).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, run);
    return run;
  }

  private async requirePull(workspaceId: string, prId: string) {
    const pull = await this.deps.pulls.getById(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    return pull;
  }

  private async run(workspaceId: string, prId: string, log?: Logger): Promise<BriefResponse> {
    const pull = await this.requirePull(workspaceId, prId);
    const { files } = await this.deps.pulls.filesAndCommits(prId);
    if (files.length === 0) {
      throw new UnprocessableError('no_changed_files', 'This pull request has no stored changed files');
    }

    const { provider, model } = await this.deps.model(workspaceId);
    let llm;
    try {
      llm = await this.deps.llm(provider);
    } catch (err) {
      if (err instanceof NotConfiguredError) throw new NotConfiguredError(NOT_CONFIGURED_MESSAGE);
      throw err;
    }

    const [intent, blastResult, reviews, attachments] = await Promise.all([
      this.deps.intent(prId),
      this.deps.blast(workspaceId, prId).then(
        (blast): { blast?: BlastRadius; failed: boolean } => ({ blast, failed: false }),
        (): { blast?: BlastRadius; failed: boolean } => ({ failed: true }),
      ),
      this.deps.reviews.reviewsForPull(prId),
      this.deps.attachments.enabledContextAttachments(workspaceId, pull.repoId),
    ]);
    const blast = blastResult.blast;

    const findings: FactFinding[] = latestReviewPerAgent(reviews).flatMap((r) =>
      r.findings.map((f) => ({ file: f.file, line: f.start_line, severity: f.severity, title: f.title })),
    );

    const ranked = rankAttachedDocs(attachments);
    let cloned = true;
    const specs: FactSpec[] = [];
    if (ranked.length > 0) {
      const read = await this.deps.docs.readForRun(workspaceId, pull.repoId, ranked);
      cloned = read.cloned;
      const byPath = new Map(read.docs.map((d) => [d.path, d.content]));
      for (const path of ranked) {
        const content = byPath.get(path);
        if (content != null && specs.length < MAX_SPECS) specs.push({ path, content });
      }
    }

    const prFiles = new Map<string, LineRange[]>();
    const factFiles = files.map((f) => {
      const ranges = newSideRanges(f.patch);
      prFiles.set(f.path, ranges);
      return { path: f.path, additions: f.additions, deletions: f.deletions, role: classifyFile(f.path), ranges };
    });

    const count = (text: string) => this.deps.tokens.count(text);
    const facts = buildFacts(
      { title: pull.title, description: pull.body, files: factFiles, intent, blast, findings, specs },
      BRIEF_INPUT_CAPS,
      count,
    );
    const { messages, trimmed, inputTokens } = fitBriefToBudget(facts, count);

    let res;
    try {
      res = await llm.completeStructured({
        model,
        schema: BriefGeneration,
        schemaName: BRIEF_SCHEMA_NAME,
        messages,
        temperature: BRIEF_TEMPERATURE,
        maxTokens: outputTokenCap(model),
        timeoutMs: BRIEF_TIMEOUT_MS,
        maxRetries: 0,
        signal: AbortSignal.timeout(BRIEF_TIMEOUT_MS),
      });
    } catch (err) {
      if (err instanceof NotConfiguredError) throw new NotConfiguredError(NOT_CONFIGURED_MESSAGE);
      log?.warn(
        { prId, provider, model, calls: 1, error: err instanceof Error ? err.name : 'unknown' },
        'brief: failed',
      );
      throw new UpstreamError('brief_failed', 'The brief could not be generated');
    }

    const blastFiles = new Set<string>();
    for (const s of blast?.changed_symbols ?? []) blastFiles.add(s.file);
    for (const d of blast?.downstream ?? []) for (const c of d.callers) blastFiles.add(c.file);

    const validated = validateBrief(res.data, { prFiles, blastFiles });
    const missing = missingInputs({
      intent,
      blast,
      blastFailed: blastResult.failed,
      specs: { attached: ranked.length, cloned, read: specs.length },
    });
    const brief = toStoredBrief(validated, {
      headSha: pull.headSha,
      generatedAt: this.deps.clock().toISOString(),
      provider,
      model,
      missing,
      trimmed,
    });
    await this.deps.store.save(prId, brief);

    log?.info(
      {
        prId,
        provider,
        model: res.model,
        calls: 1,
        attempts: res.attempts,
        inputTokens,
        tokensIn: res.tokensIn,
        tokensOut: res.tokensOut,
        costUsd: res.costUsd,
        ...validated.stats,
        missing,
        trimmed,
      },
      'brief: generated',
    );
    return { brief, stale: false };
  }
}
