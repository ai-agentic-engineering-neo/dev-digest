import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import routes from './routes.js';
import { ReviewService } from './service.js';
import type { ReviewsRuntime } from './runtime.js';
import type { AgentRow } from '../../db/rows.js';
import type {
  ReviewAgents,
  ReviewIntent,
  ReviewRepoIntel,
  TokenCounter,
} from './application/ports.js';
import { RunSkills } from './application/run-skills.js';
import { DrizzleRunSkillsRepository } from './infrastructure/drizzle-run-skills.repository.js';

/** What the app composition root needs from reviews (boot-time reaper). */
export interface ReviewsFacade {
  /** Mark runs left 'running' by a dead process as failed. Returns the count. */
  reapStaleRuns(): Promise<number>;
}

export interface ReviewsModule {
  routes: FastifyPluginAsync;
  facade: ReviewsFacade;
}

export function createReviewsModule(deps: {
  /** Only the Container members reviews reads (db, runBus, git, llm). */
  runtime: ReviewsRuntime;
  agents: ReviewAgents<AgentRow>;
  repoIntel: ReviewRepoIntel;
  tokenizer: TokenCounter;
  /** Without it runs carry no `## Stated intent` section. */
  intent?: ReviewIntent;
}): ReviewsModule {
  const runSkills = new RunSkills({
    agents: deps.agents,
    tokenizer: deps.tokenizer,
    runs: new DrizzleRunSkillsRepository(deps.runtime.db),
  });
  const service = new ReviewService(deps.runtime, {
    agents: deps.agents,
    repoIntel: deps.repoIntel,
    runSkills,
    ...(deps.intent ? { intent: deps.intent } : {}),
  });
  return {
    routes: async (app: FastifyInstance) => routes(app, service),
    facade: { reapStaleRuns: () => service.reapStaleRuns() },
  };
}
