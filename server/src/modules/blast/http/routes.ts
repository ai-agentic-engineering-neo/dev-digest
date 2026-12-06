import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BlastRadius, PrHistory } from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { GetPrBlastRadius } from '../application/get-pr-blast-radius.js';
import type { GetPrPriorPulls } from '../application/get-pr-prior-pulls.js';
import { toBlastDto, toPrHistoryDto } from './dto.js';

export interface BlastUseCases {
  getPrBlastRadius: GetPrBlastRadius;
  getPrPriorPulls: GetPrPriorPulls;
}

export default function blastRoutes(appBase: FastifyInstance, useCases: BlastUseCases): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/pulls/:id/blast',
    { schema: { params: IdParams, response: { 200: BlastRadius } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const map = await useCases.getPrBlastRadius.execute({ workspaceId, prId: req.params.id });
      return toBlastDto(map);
    },
  );

  app.get(
    '/pulls/:id/history',
    { schema: { params: IdParams, response: { 200: PrHistory } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const pulls = await useCases.getPrPriorPulls.execute({ workspaceId, prId: req.params.id });
      return toPrHistoryDto(pulls);
    },
  );
}
