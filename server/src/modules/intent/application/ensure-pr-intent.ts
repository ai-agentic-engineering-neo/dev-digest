import { NotFoundError } from '../../../kernel/errors.js';
import { deriveConfidence } from '../domain/confidence.js';
import { buildEvidence, cleanBody, effectiveFiles } from '../domain/evidence.js';
import type {
  ChangedFile,
  FileOutline,
  IntentSource,
  LinkedResult,
  PrIntent,
  PullInputs,
} from '../domain/intent.js';
import {
  docRef,
  issueRef,
  parseLinks,
  planLinks,
  type LinkPlan,
  type ParsedLink,
} from '../domain/links.js';
import { sanitizeExtraction } from '../domain/sanitize.js';
import {
  canonicalBaseInputs,
  canonicalInputs,
  canonicalPrInputs,
  isGitHubUnreachable,
} from '../domain/staleness.js';
import type {
  Clock,
  FeatureModels,
  Hasher,
  IntentExtractor,
  IntentRepository,
  LinkedSourceFetcher,
  Logger,
  ModelChoice,
  PullEvidenceReader,
} from './ports.js';

/**
 * `if_missing` (viewing) never touches a stored intent; `if_changed` (review
 * run) reuses it while its inputs are unchanged; `force` (button) always calls
 * the model.
 */
export type EnsureMode = 'if_missing' | 'if_changed' | 'force';
export type EnsureTrigger = 'view' | 'review' | 'manual';
export type EnsureOutcome = 'computed' | 'reused';

export interface EnsurePrIntentCommand {
  workspaceId: string;
  prId: string;
  mode: EnsureMode;
  trigger: EnsureTrigger;
  /** The files of the run's diff; used while the PR has no stored files. */
  changedFiles?: ChangedFile[];
}

export interface EnsurePrIntentResult {
  intent: PrIntent;
  outcome: EnsureOutcome;
  /** The PR changed after this intent was created. */
  stale: boolean;
}

interface Computation {
  intent: PrIntent;
  outcome: EnsureOutcome;
}

interface Flight {
  mode: EnsureMode;
  promise: Promise<Computation>;
}

interface Job {
  command: EnsurePrIntentCommand;
  pull: PullInputs;
  files: FileOutline[];
  model: ModelChoice;
  baseHash: string;
}

export class EnsurePrIntent {
  /** Single-flight, in memory: one API instance per database. */
  private readonly flights = new Map<string, Flight>();
  /** Start order of computations, and per PR the newest one that was saved. */
  private started = 0;
  private readonly saved = new Map<string, number>();
  private readonly writes = new Map<string, Promise<void>>();

  constructor(
    private readonly deps: {
      intents: IntentRepository;
      pulls: PullEvidenceReader;
      links: LinkedSourceFetcher;
      extractor: IntentExtractor;
      models: FeatureModels;
      hasher: Hasher;
      clock: Clock;
      logger: Logger;
    },
  ) {}

  async execute(command: EnsurePrIntentCommand): Promise<EnsurePrIntentResult> {
    const { workspaceId, prId, mode } = command;
    const pull = await this.deps.pulls.load(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const prHash = this.deps.hasher.sha256(canonicalPrInputs(pull));
    const result = (c: Computation): EnsurePrIntentResult => ({
      ...c,
      stale: c.intent.prHash !== prHash,
    });

    // Viewing a PR with a stored intent costs nothing: no model, no GitHub.
    if (mode === 'if_missing') {
      const stored = await this.deps.intents.get(workspaceId, prId);
      if (stored) return result({ intent: stored, outcome: 'reused' });
    }

    const model = await this.deps.models.resolveFeatureModel(workspaceId, 'review_intent');
    const files = effectiveFiles(pull.files, command.changedFiles);
    const baseHash = this.deps.hasher.sha256(
      canonicalBaseInputs({ pull, files, provider: model.provider, model: model.model }),
    );
    return result(await this.singleFlight({ command, pull, files, model, baseHash }));
  }

  /**
   * Joins a running computation with equal inputs. A reused answer is only taken
   * over when it satisfies this request's mode; otherwise it computes itself.
   */
  private async singleFlight(job: Job): Promise<Computation> {
    const { workspaceId, prId, mode } = job.command;
    const key = `${workspaceId}:${prId}:${job.baseHash}`;

    for (let running = this.flights.get(key); running; running = this.flights.get(key)) {
      const joined = await running.promise;
      const acceptable =
        joined.outcome === 'computed' ||
        mode === 'if_missing' ||
        (mode === 'if_changed' && running.mode === 'if_changed');
      if (acceptable) return joined;
    }

    const order = ++this.started;
    // No await between the lookup above and this registration.
    const promise: Promise<Computation> = this.compute(job, order).finally(() => {
      if (this.flights.get(key)?.promise === promise) this.flights.delete(key);
    });
    this.flights.set(key, { mode, promise });
    return promise;
  }

  private async compute(job: Job, order: number): Promise<Computation> {
    const { command, pull, files, model, baseHash } = job;
    const { workspaceId, prId, mode, trigger } = command;
    const startedAt = this.deps.clock.now().getTime();

    const stored = mode === 'force' ? null : await this.deps.intents.get(workspaceId, prId);
    if (mode === 'if_missing' && stored) return { intent: stored, outcome: 'reused' };

    const { linked, plan } = await this.readLinks(pull);
    const inputHash = this.deps.hasher.sha256(canonicalInputs(baseHash, linked));

    if (mode === 'if_changed' && stored) {
      const reason =
        stored.inputHash === inputHash
          ? 'unchanged'
          : stored.baseHash === baseHash && isGitHubUnreachable(linked, stored.sources)
            ? 'github_unavailable'
            : null;
      if (reason) {
        this.deps.logger.info({ prId, reason, trigger }, 'intent: reused');
        return { intent: stored, outcome: 'reused' };
      }
    }

    const evidence = buildEvidence({ pull, files, linked, external: plan.external });
    const answer = await this.deps.extractor.extract({ blocks: evidence.blocks, model });
    const intent: PrIntent = {
      prId,
      ...sanitizeExtraction(answer.extraction, pull.title),
      confidence: deriveConfidence(evidence.sources, evidence.substantive),
      sources: evidence.sources,
      headSha: pull.headSha,
      prHash: this.deps.hasher.sha256(canonicalPrInputs(pull)),
      baseHash,
      inputHash,
      provider: model.provider,
      model: model.model,
      tokensIn: answer.tokensIn,
      tokensOut: answer.tokensOut,
      costUsd: answer.costUsd,
      computedAt: this.deps.clock.now(),
    };
    await this.save(workspaceId, prId, intent, order);

    this.deps.logger.info(
      {
        prId,
        provider: intent.provider,
        model: intent.model,
        tokensIn: intent.tokensIn,
        tokensOut: intent.tokensOut,
        costUsd: intent.costUsd,
        confidence: intent.confidence,
        sources: countSources(intent.sources),
        durationMs: this.deps.clock.now().getTime() - startedAt,
        trigger,
      },
      'intent: computed',
    );
    return { intent, outcome: 'computed' };
  }

  /**
   * Links of the description and commit messages first, then the documents the
   * fetched issues point at (task → plan). Nothing is followed further.
   */
  private async readLinks(pull: PullInputs): Promise<{ linked: LinkedResult[]; plan: LinkPlan }> {
    const context = { repo: pull.repo, headSha: pull.headSha };
    const fromBody = parseLinks(cleanBody(pull.body), pull.repo, pull.number);
    const fromCommits = pull.commits.flatMap((m) => parseLinks(m, pull.repo, pull.number));
    const first = planLinks([...fromBody, ...fromCommits]);

    const issues = await Promise.all(
      first.issues.map(async (link) => ({
        link,
        fetched: await this.deps.links.fetchIssue(context, link),
      })),
    );
    const fromIssues: ParsedLink[] = issues.flatMap(({ link, fetched }) =>
      parseLinks(fetched.text, link.repo, pull.number, pull.repo).filter((l) => l.type === 'doc'),
    );
    // Origin order: description, linked issues, commits.
    const plan = planLinks([...fromBody, ...fromIssues, ...fromCommits]);

    const docs = await Promise.all(plan.docs.map((link) => this.deps.links.fetchDoc(context, link)));

    const linked: LinkedResult[] = [
      ...docs.map((d) => ({ kind: 'doc' as const, ...d })),
      ...plan.unsupportedDocs.map((d) => skippedDoc(d, pull, 'unsupported')),
      ...plan.skippedDocs.map((d) => skippedDoc(d, pull, 'skipped_limit')),
      ...issues.map(({ fetched }) => ({ kind: 'issue' as const, ...fetched })),
      ...first.skippedIssues.map((link) => ({
        kind: 'issue' as const,
        ref: issueRef(link, pull.repo),
        status: 'skipped_limit' as const,
        text: '',
        notRead: true as const,
      })),
    ];
    return { linked, plan };
  }

  /** Writes per PR run one at a time; the computation started later wins. */
  private async save(
    workspaceId: string,
    prId: string,
    intent: PrIntent,
    order: number,
  ): Promise<void> {
    const key = `${workspaceId}:${prId}`;
    const previous = this.writes.get(key) ?? Promise.resolve();
    const write = previous
      .catch(() => undefined)
      .then(async () => {
        if ((this.saved.get(key) ?? 0) > order) return;
        await this.deps.intents.upsert(workspaceId, prId, intent);
        this.saved.set(key, order);
      });
    this.writes.set(key, write);
    try {
      await write;
    } finally {
      if (this.writes.get(key) === write) this.writes.delete(key);
    }
  }
}

function skippedDoc(
  link: LinkPlan['docs'][number],
  pull: PullInputs,
  status: 'unsupported' | 'skipped_limit',
): LinkedResult {
  const ref = docRef(link.repo, link.path, link.ref, pull.repo);
  return { kind: 'doc', ref, status, text: '', notRead: true };
}

/** `{ "doc:used": 1, … }`: names and counts only, no author content. */
function countSources(sources: readonly IntentSource[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const s of sources) {
    const key = `${s.kind}:${s.status}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
