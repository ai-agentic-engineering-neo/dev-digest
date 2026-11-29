import { z } from 'zod';

/** Response of `GET /repos/:id/index-state`: every field of the domain `IndexState`. */
export const IndexStateResponse = z.object({
  repoId: z.string(),
  status: z.enum(['full', 'partial', 'degraded', 'failed']),
  filesIndexed: z.number().int(),
  filesSkipped: z.number().int(),
  durationMs: z.number(),
  reason: z.string().optional(),
  lastIndexedSha: z.string(),
  indexerVersion: z.number().int(),
  /** Serialized as an ISO string. */
  updatedAt: z.date(),
  degraded: z.boolean().optional(),
  // A plain string: the value comes from the untyped `stats` jsonb column.
  degradedReason: z.string().optional(),
});

/** Response of `POST /repos/:id/resync`; `jobId` is absent when the enqueue failed. */
export const ResyncAcceptedResponse = z.object({
  status: z.literal('accepted'),
  jobId: z.string().optional(),
  degraded: z.literal(true).optional(),
  reason: z.literal('no_handler').optional(),
});
