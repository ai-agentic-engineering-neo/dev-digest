import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrIntentResponse } from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { EnsurePrIntent } from '../application/ensure-pr-intent.js';
import type { GetPrIntent } from '../application/get-pr-intent.js';
import { toIntentDto } from './dto.js';

export interface IntentUseCases {
  get: GetPrIntent;
  ensure: EnsurePrIntent;
}

const schema = { params: IdParams, response: { 200: PrIntentResponse } };

export default function intentRoutes(appBase: FastifyInstance, useCases: IntentUseCases): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const context = (req: Parameters<typeof getContext>[1]) => getContext(app.container, req);

  app.get('/pulls/:id/intent', { schema }, async (req) => {
    const { workspaceId } = await context(req);
    const found = await useCases.get.execute({ workspaceId, prId: req.params.id });
    return { intent: found ? toIntentDto(found.intent, found.stale) : null };
  });

  // Computes only a missing intent; a stored one (stale too) is returned as is.
  app.post(
    '/pulls/:id/intent',
    { schema, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const { intent, stale } = await useCases.ensure.execute({
        workspaceId,
        prId: req.params.id,
        mode: 'if_missing',
        trigger: 'view',
      });
      return { intent: toIntentDto(intent, stale) };
    },
  );

  app.post(
    '/pulls/:id/intent/recompute',
    { schema, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const { intent, stale } = await useCases.ensure.execute({
        workspaceId,
        prId: req.params.id,
        mode: 'force',
        trigger: 'manual',
      });
      return { intent: toIntentDto(intent, stale) };
    },
  );
}
