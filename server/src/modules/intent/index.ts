import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { GitHubClient, LLMProvider } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import { AppError } from '../../kernel/errors.js';
import { EnsurePrIntent, type EnsureOutcome } from './application/ensure-pr-intent.js';
import { GetPrIntent } from './application/get-pr-intent.js';
import type { ChangedFile, FeatureModels, Logger, ModelChoice } from './application/ports.js';
import type { Confidence } from './domain/intent.js';
import { formatIntentSlot, summarizeSources } from './domain/prompt-slot.js';
import intentRoutes from './http/routes.js';
import { DrizzleIntentRepository } from './infrastructure/drizzle-intent.repository.js';
import { DrizzlePullEvidenceReader } from './infrastructure/drizzle-pull-evidence.reader.js';
import { GithubLinkedSourceFetcher } from './infrastructure/github-linked-source.fetcher.js';
import { LlmIntentExtractor } from './infrastructure/llm-intent.extractor.js';
import { Sha256Hasher } from './infrastructure/sha256.hasher.js';

/** What a review run gets: the prompt slot and what its run log says about it. */
export interface IntentForReview {
  slot: string;
  outcome: EnsureOutcome;
  confidence: Confidence;
  sourcesUsed: string[];
  /** Sources that were not obtained, each with the reason. */
  missing: string[];
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

export interface IntentFacade {
  /**
   * The intent of a PR for a review run, recomputed when its inputs changed.
   * Never throws: null means skipped, and `onSkip` gets a reason fit for the run log.
   */
  forReview(
    workspaceId: string,
    prId: string,
    opts?: { changedFiles?: ChangedFile[]; onSkip?: (reason: string) => void },
  ): Promise<IntentForReview | null>;
}

export interface IntentModule {
  routes: FastifyPluginAsync;
  facade: IntentFacade;
}

export function createIntentModule(deps: {
  db: Db;
  models: FeatureModels;
  github: () => Promise<GitHubClient>;
  llm: (provider: ModelChoice['provider']) => Promise<LLMProvider>;
  logger: Logger;
}): IntentModule {
  const { logger } = deps;
  const intents = new DrizzleIntentRepository(deps.db);
  const pulls = new DrizzlePullEvidenceReader(deps.db);
  const hasher = new Sha256Hasher();
  const ensure = new EnsurePrIntent({
    intents,
    pulls,
    links: new GithubLinkedSourceFetcher(deps.github),
    extractor: new LlmIntentExtractor({ llm: deps.llm, logger }),
    models: deps.models,
    hasher,
    clock: { now: () => new Date() },
    logger,
  });
  const useCases = { get: new GetPrIntent({ intents, pulls, hasher }), ensure };

  return {
    routes: async (app: FastifyInstance) => intentRoutes(app, useCases),
    facade: {
      async forReview(workspaceId, prId, opts = {}) {
        try {
          const { intent, outcome } = await ensure.execute({
            workspaceId,
            prId,
            mode: 'if_changed',
            trigger: 'review',
            ...(opts.changedFiles ? { changedFiles: opts.changedFiles } : {}),
          });
          const { used, missing } = summarizeSources(intent.sources);
          return {
            slot: formatIntentSlot(intent),
            outcome,
            confidence: intent.confidence,
            sourcesUsed: used,
            missing,
            provider: intent.provider,
            model: intent.model,
            tokensIn: intent.tokensIn,
            tokensOut: intent.tokensOut,
            costUsd: intent.costUsd,
          };
        } catch (err) {
          // Only our own error messages are known to carry no author content (a failed
          // query, for one, quotes its parameters): anything else is logged by name.
          const known = err instanceof AppError;
          const name = err instanceof Error ? err.name : 'unknown';
          logger.warn({ prId, reason: known ? err.message : name }, 'intent: skipped');
          opts.onSkip?.(known ? err.message : 'unexpected error');
          return null;
        }
      },
    },
  };
}
