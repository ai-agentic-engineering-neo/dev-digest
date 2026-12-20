import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CiExport,
  CiExportInput,
  CiInstallation,
  CiPreview,
  CiRefreshInput,
  CiRefreshReport,
  CiRunList,
  CiRunsQuery,
  CiUpdateResult,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { CiRepository } from './repository.js';
import { CiService } from './service.js';
import { CiIngestService } from './ingest.js';

const RefreshBody = z.preprocess((body) => body ?? {}, CiRefreshInput);

/**
 * Export-to-CI + CI runs. Transport only.
 *   POST /agents/:id/ci/preview      → the bundle files, no GitHub write
 *   POST /agents/:id/export-ci       → commit to devdigest/ci and open or reuse the PR
 *   POST /agents/:id/export-ci/zip   → the same files as a zip, GitHub untouched
 *   GET  /agents/:id/ci/installations
 *   POST /agents/:id/ci/update       → re-export the outdated installations
 *   POST /ci/refresh                 → ingest finished Actions runs
 *   GET  /ci/runs                    → stored CI runs
 */
export default async function ciRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;

  const store = new CiRepository(container.db);
  const service = new CiService({
    agents: container.agentsRepo,
    skills: container.skillsService,
    repos: container.repoStore,
    store,
    github: () => container.github(),
    yaml: container.ciYaml,
    zip: container.ciZip,
    runner: container.runnerBundle,
    clock: () => new Date(),
  });
  const ingest = new CiIngestService({
    store,
    repos: container.repoStore,
    agents: container.agentsRepo,
    pulls: container.pullStore,
    runs: container.reviewRepo,
    github: () => container.github(),
    actions: () => container.githubActions(),
    clock: () => new Date(),
  });

  app.post(
    '/agents/:id/ci/preview',
    { schema: { params: IdParams, body: CiExportInput, response: { 200: CiPreview } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.preview(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/agents/:id/export-ci',
    { schema: { params: IdParams, body: CiExportInput, response: { 200: CiExport } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.export(workspaceId, req.params.id, req.body);
    },
  );

  app.post('/agents/:id/export-ci/zip', { schema: { params: IdParams, body: CiExportInput } }, async (req, reply) => {
    const { workspaceId } = await getContext(container, req);
    const bytes = await service.zip(workspaceId, req.params.id, req.body);
    return reply
      .header('content-type', 'application/zip')
      .header('content-disposition', 'attachment; filename="devdigest-ci.zip"')
      .send(Buffer.from(bytes));
  });

  app.get(
    '/agents/:id/ci/installations',
    { schema: { params: IdParams, response: { 200: z.array(CiInstallation) } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.installations(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/ci/update',
    { schema: { params: IdParams, response: { 200: CiUpdateResult } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.update(workspaceId, req.params.id);
    },
  );

  app.post('/ci/refresh', { schema: { body: RefreshBody, response: { 200: CiRefreshReport } } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return ingest.refresh(workspaceId, req.body as CiRefreshInput);
  });

  app.get('/ci/runs', { schema: { querystring: CiRunsQuery, response: { 200: CiRunList } } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return ingest.listRuns(workspaceId, req.query);
  });
}
