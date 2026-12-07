/**
 * App composition root for modules. The only file (besides module `index.ts`
 * files) that imports other modules' `index.ts`.
 *
 * Builds every module from the adapter/runtime `Container`, passes facades as
 * other modules' ports, and exposes:
 *   - `modules`: the facades, decorated on Fastify as `app.modules`;
 *   - `routes`: route plugins in registration order;
 *   - `registerJobs()`: every JobRunner handler, called once before routes.
 */
import type { FastifyPluginAsync } from 'fastify';
import type { Container } from './platform/container.js';
import type { Logger } from './kernel/ports.js';
import { createConventionsModule } from './modules/conventions/index.js';
import { createBlastModule } from './modules/blast/index.js';
import { createIntentModule } from './modules/intent/index.js';
import { createSettingsModule } from './modules/settings/index.js';
import { createSkillsModule } from './modules/skills/index.js';
import { createReposModule } from './modules/repos/index.js';
import { createPullsModule } from './modules/pulls/index.js';
import { createPollingModule } from './modules/polling/index.js';
import { createWorkspaceModule } from './modules/workspace/index.js';
import { createAgentsModule, type AgentsFacade } from './modules/agents/index.js';
import { createReviewsModule, type ReviewsFacade } from './modules/reviews/index.js';
import { createRepoIntelModule, type RepoIntel } from './modules/repo-intel/index.js';

/** Module-level test doubles (adapter doubles live in `ContainerOverrides`). */
export interface ModuleOverrides {
  /** Replaces the repo-intel read facade (reviews, blast + `/index-state`); jobs stay real. */
  repoIntel?: RepoIntel;
}

/** Facades of modules that other modules or the app consume. */
export interface AppModules {
  agents: AgentsFacade;
  reviews: ReviewsFacade;
  repoIntel: RepoIntel;
}

export interface ComposedApp {
  modules: AppModules;
  routes: FastifyPluginAsync[];
  registerJobs(): void;
}

export function composeModules(
  container: Container,
  logger: Logger,
  overrides: ModuleOverrides = {},
): ComposedApp {
  const settings = createSettingsModule({ container });
  const skills = createSkillsModule({ db: container.db, tokenizer: container.tokenizer });
  const agents = createAgentsModule({ db: container.db, skills: skills.facade });
  const repos = createReposModule({ container });
  const repoIntel = createRepoIntelModule({
    container,
    repos: repos.facade,
    ...(overrides.repoIntel ? { override: overrides.repoIntel } : {}),
  });
  const conventions = createConventionsModule({
    db: container.db,
    repos: repos.facade,
    samples: repoIntel.facade,
    clone: container.git,
    models: settings.facade,
    skills: skills.facade,
    llm: (provider) => container.llm(provider),
    logger,
  });
  const intent = createIntentModule({
    db: container.db,
    models: settings.facade,
    github: () => container.github(),
    llm: (provider) => container.llm(provider),
    logger,
  });
  const blast = createBlastModule({
    db: container.db,
    repoIntel: repoIntel.facade,
    github: () => container.github(),
    logger,
  });
  const reviews = createReviewsModule({
    runtime: container,
    agents: agents.facade,
    repoIntel: repoIntel.facade,
    tokenizer: container.tokenizer,
    intent: intent.facade,
  });

  return {
    modules: { agents: agents.facade, reviews: reviews.facade, repoIntel: repoIntel.facade },
    // Same order as the former `modules/index.ts` registry.
    routes: [
      settings.routes,
      repos.routes,
      createPullsModule({ db: container.db }).routes,
      createPollingModule().routes,
      createWorkspaceModule().routes,
      agents.routes,
      skills.routes,
      reviews.routes,
      intent.routes,
      repoIntel.routes,
      blast.routes,
      conventions.routes,
    ],
    registerJobs() {
      repos.registerJobs(); // clone
      repoIntel.registerJobs(); // repo-intel-index / -refresh / -resync
    },
  };
}
