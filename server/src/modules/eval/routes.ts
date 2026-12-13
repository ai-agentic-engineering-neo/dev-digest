import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  EvalAgentSummary,
  EvalCase,
  EvalCaseDraft,
  EvalCaseInput,
  EvalCasePatch,
  EvalDashboard,
  EvalRunAllResult,
  EvalRunDetail,
  EvalRunSummary,
  EvalSummaryQuery,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams, OkResponse } from '../_shared/schemas.js';
import { DEFAULT_SUMMARY_DAYS } from './constants.js';

/**
 * M6 — eval module.
 *   POST   /findings/:id/eval-case-draft → unsaved case for a triaged finding
 *   GET    /agents/:id/eval-cases        → the agent's cases with their last result
 *   POST   /agents/:id/eval-cases        → create a case
 *   PATCH  /eval-cases/:id               → edit a case (version + 1)
 *   DELETE /eval-cases/:id               → delete a case (history keeps its snapshot)
 *   POST   /eval-cases/:id/run           → run one case (202)
 *   POST   /agents/:id/eval-runs         → run the agent's active cases (202)
 *   GET    /agents/:id/eval-runs         → run history, newest first
 *   POST   /eval-runs/run-all            → a suite run per enabled agent (202)
 *   GET    /eval-runs/:id                → one run with its per-case results
 *   GET    /evals/agents/:id?days=       → one agent's metrics, trend, alert
 *   GET    /evals/dashboard              → every agent with cases
 * The run-starting POSTs take no body.
 */
export default async function evalRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = app.container.evalService;

  app.post(
    '/findings/:id/eval-case-draft',
    { schema: { params: IdParams, response: { 200: EvalCaseDraft } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.draftFromFinding(workspaceId, req.params.id);
    },
  );

  app.get(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, response: { 200: z.array(EvalCase) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.listCases(workspaceId, req.params.id);
    },
  );

  app.post(
    '/agents/:id/eval-cases',
    { schema: { params: IdParams, body: EvalCaseInput, response: { 201: EvalCase } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const created = await service.createCase(workspaceId, req.params.id, req.body);
      reply.code(201);
      return created;
    },
  );

  app.patch(
    '/eval-cases/:id',
    { schema: { params: IdParams, body: EvalCasePatch, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.updateCase(workspaceId, req.params.id, req.body);
    },
  );

  app.delete(
    '/eval-cases/:id',
    { schema: { params: IdParams, response: { 200: OkResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      await service.deleteCase(workspaceId, req.params.id);
      return { ok: true };
    },
  );

  app.post(
    '/eval-cases/:id/run',
    { schema: { params: IdParams, response: { 202: EvalRunSummary } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const { run } = await service.startCaseRun(workspaceId, req.params.id);
      reply.code(202);
      return run;
    },
  );

  app.post(
    '/agents/:id/eval-runs',
    { schema: { params: IdParams, response: { 202: EvalRunSummary } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const { run } = await service.startSuiteRun(workspaceId, req.params.id);
      reply.code(202);
      return run;
    },
  );

  app.get(
    '/agents/:id/eval-runs',
    { schema: { params: IdParams, response: { 200: z.array(EvalRunSummary) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.listRuns(workspaceId, req.params.id);
    },
  );

  app.post('/eval-runs/run-all', { schema: { response: { 202: EvalRunAllResult } } }, async (req, reply) => {
    const { workspaceId } = await getContext(app.container, req);
    const result = await service.runAll(workspaceId);
    reply.code(202);
    return result;
  });

  app.get(
    '/eval-runs/:id',
    { schema: { params: IdParams, response: { 200: EvalRunDetail } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.getRun(workspaceId, req.params.id);
    },
  );

  app.get(
    '/evals/agents/:id',
    { schema: { params: IdParams, querystring: EvalSummaryQuery, response: { 200: EvalAgentSummary } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.agentSummary(workspaceId, req.params.id, Number(req.query.days ?? DEFAULT_SUMMARY_DAYS));
    },
  );

  app.get('/evals/dashboard', { schema: { response: { 200: EvalDashboard } } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.dashboard(workspaceId);
  });
}
