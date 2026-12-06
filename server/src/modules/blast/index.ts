import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import type { Logger } from '../../kernel/ports.js';
import { GetPrBlastRadius } from './application/get-pr-blast-radius.js';
import type { BlastIndex } from './application/ports.js';
import blastRoutes from './http/routes.js';
import { DrizzlePullChangedFilesReader } from './infrastructure/drizzle-pull-changed-files.reader.js';

export interface BlastModule {
  routes: FastifyPluginAsync;
}

export function createBlastModule(deps: { db: Db; repoIntel: BlastIndex; logger: Logger }): BlastModule {
  const useCases = {
    getPrBlastRadius: new GetPrBlastRadius({
      pulls: new DrizzlePullChangedFilesReader(deps.db),
      index: deps.repoIntel,
      logger: deps.logger,
    }),
  };
  return { routes: async (app: FastifyInstance) => blastRoutes(app, useCases) };
}
