import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BlastRadius } from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { GetPrBlastRadius } from '../application/get-pr-blast-radius.js';
import { toBlastDto } from './dto.js';

export interface BlastUseCases {
  getPrBlastRadius: GetPrBlastRadius;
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
}
