import { z } from 'zod';

/** `/repos/:id/conventions/:conventionId`. */
export const ConventionParams = z.object({
  id: z.string().uuid(),
  conventionId: z.string().uuid(),
});
