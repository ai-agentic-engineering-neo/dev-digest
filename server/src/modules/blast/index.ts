import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { GitHubClient } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import type { Logger } from '../../kernel/ports.js';
import { GetPrBlastRadius } from './application/get-pr-blast-radius.js';
import { GetPrPriorPulls } from './application/get-pr-prior-pulls.js';
import type { BlastIndex } from './application/ports.js';
import blastRoutes from './http/routes.js';
import { DrizzlePullChangedFilesReader } from './infrastructure/drizzle-pull-changed-files.reader.js';
import { DrizzlePullHistoryContextReader } from './infrastructure/drizzle-pull-history-context.reader.js';
import { GithubPriorPullsSource } from './infrastructure/github-prior-pulls.source.js';

export interface BlastModule {
  routes: FastifyPluginAsync;
}

export function createBlastModule(deps: {
  db: Db;
  repoIntel: BlastIndex;
  github: () => Promise<GitHubClient>;
  logger: Logger;
}): BlastModule {
  const useCases = {
    getPrBlastRadius: new GetPrBlastRadius({
      pulls: new DrizzlePullChangedFilesReader(deps.db),
      index: deps.repoIntel,
      logger: deps.logger,
    }),
    getPrPriorPulls: new GetPrPriorPulls({
      pulls: new DrizzlePullHistoryContextReader(deps.db),
      source: new GithubPriorPullsSource(deps.github),
      logger: deps.logger,
    }),
  };
  return { routes: async (app: FastifyInstance) => blastRoutes(app, useCases) };
}
