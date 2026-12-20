import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  AgentEstimate,
  AgentEstimatesQuery,
  MultiAgentRun,
  MultiAgentRunRequest,
  MultiAgentRunStarted,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { MultiAgentRepository } from './repository.js';
import { MultiAgentService } from './service.js';

/**
 * multi-agent module.
 *   POST /pulls/:id/multi-agent-runs         {agent_ids} → start one run per agent; returns the multi-run id
 *   GET  /multi-agent-runs/:id                           → the multi-run, one column per agent
 *   GET  /pulls/:id/multi-agent-runs/latest              → the PR's newest multi-run (404 when none)
 *   GET  /agents/estimates?pr_id&agent_ids=a,b           → expected duration and cost per agent
 */

/** A missing body reaches the validator as `{}` so it answers 422, not a parse error. */
const LaunchBody = z.preprocess((body) => body ?? {}, MultiAgentRunRequest);

export default async function multiAgentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new MultiAgentService({
    store: new MultiAgentRepository(container.db),
    startRuns: (workspaceId, prId, agents, log) => container.reviewService.runReview(workspaceId, prId, agents, log),
    runs: container.reviewRepo,
    estimates: container.reviewRepo,
    agents: container.agentsRepo,
    pulls: container.pullStore,
  });

  // Same per-route limit as POST /pulls/:id/review: each launch fans out to LLM runs.
  app.post(
    '/pulls/:id/multi-agent-runs',
    {
      schema: { params: IdParams, body: LaunchBody, response: { 200: MultiAgentRunStarted } },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.launch(workspaceId, req.params.id, req.body.agent_ids, req.log);
    },
  );

  app.get(
    '/multi-agent-runs/:id',
    { schema: { params: IdParams, response: { 200: MultiAgentRun } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.read(workspaceId, req.params.id);
    },
  );

  app.get(
    '/pulls/:id/multi-agent-runs/latest',
    { schema: { params: IdParams, response: { 200: MultiAgentRun } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.readLatest(workspaceId, req.params.id);
    },
  );

  // A static segment: Fastify matches it before the agents module's `/agents/:id`.
  app.get(
    '/agents/estimates',
    { schema: { querystring: AgentEstimatesQuery, response: { 200: z.array(AgentEstimate) } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.estimates(workspaceId, req.query.pr_id, req.query.agent_ids);
    },
  );
}
