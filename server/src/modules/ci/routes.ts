import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { CiInstallInput, CiPreviewInput, CiRunsQuery } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { CiRepository } from './repository.js';
import { CiService } from './service.js';

/**
 * ci module — export a review agent to GitHub Actions and ingest its runs.
 *   POST /agents/:id/export-ci/preview → generated files (writes nothing)
 *   POST /agents/:id/export-ci         → install (open PR | files), records the installation
 *   GET  /agents/:id/ci                → installations + latest run each
 *   POST /agents/:id/ci/update         → regenerate everything except the workflow, per repo
 *   GET  /ci/runs                      → paged runs (newest first)
 *   POST /ci/runs/refresh              → the ONLY writer of ci_runs (GitHub API ingest)
 */
const PREVIEW_LIMIT = { rateLimit: { max: 30, timeWindow: '1 minute' } };
const WRITE_LIMIT = { rateLimit: { max: 5, timeWindow: '1 minute' } };
const REFRESH_LIMIT = { rateLimit: { max: 6, timeWindow: '1 minute' } };

export default async function ciRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new CiService({
    repository: new CiRepository(container.db),
    agents: container.agentsRepo,
    repos: container.reposRepo,
    github: () => container.github(),
    githubActions: () => container.githubActions(),
    runnerBundle: container.runnerBundle,
    log: app.log,
  });
  const ws = async (req: Parameters<typeof getContext>[1]) =>
    (await getContext(container, req)).workspaceId;

  app.post(
    '/agents/:id/export-ci/preview',
    { schema: { params: IdParams, body: CiPreviewInput }, config: PREVIEW_LIMIT },
    async (req) => service.preview(await ws(req), req.params.id, req.body),
  );

  app.post(
    '/agents/:id/export-ci',
    { schema: { params: IdParams, body: CiInstallInput }, config: WRITE_LIMIT },
    async (req) => service.install(await ws(req), req.params.id, req.body),
  );

  app.get('/agents/:id/ci', { schema: { params: IdParams } }, async (req) =>
    service.overview(await ws(req), req.params.id),
  );

  app.post(
    '/agents/:id/ci/update',
    { schema: { params: IdParams }, config: WRITE_LIMIT },
    async (req) => service.update(await ws(req), req.params.id),
  );

  app.get('/ci/runs', { schema: { querystring: CiRunsQuery } }, async (req) =>
    service.listRuns(await ws(req), req.query),
  );

  app.post('/ci/runs/refresh', { config: REFRESH_LIMIT }, async (req) =>
    service.refresh(await ws(req)),
  );
}
