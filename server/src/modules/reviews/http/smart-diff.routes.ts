import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { SmartDiffResponse } from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { GetSmartDiff } from '../application/get-smart-diff.js';
import { toSmartDiffDto } from './smart-diff.dto.js';

export default function smartDiffRoutes(appBase: FastifyInstance, getSmartDiff: GetSmartDiff): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();

  app.get(
    '/pulls/:id/smart-diff',
    { schema: { params: IdParams, response: { 200: SmartDiffResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return toSmartDiffDto(await getSmartDiff.execute({ workspaceId, prId: req.params.id }));
    },
  );
}
