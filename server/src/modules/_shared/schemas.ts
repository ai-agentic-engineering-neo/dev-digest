import { z } from 'zod';

/**
 * Shared route param schemas. Most `/:id` routes address a DB row whose primary
 * key is a uuid (see db/schema/*), so validate that shape at the edge — an
 * invalid id becomes a clean 422 instead of a downstream DB/500.
 *
 * NOTE: not every `:id` is a uuid (e.g. `/providers/:id` where id is a provider
 * name like "openai"); those routes use their own schema.
 */
export const IdParams = z.object({ id: z.string().uuid() });
export type IdParams = z.infer<typeof IdParams>;

/** Response body of routes that only acknowledge (`{ ok: true }`). */
export const OkResponse = z.object({ ok: z.boolean() });
export type OkResponse = z.infer<typeof OkResponse>;

/** `?repoId=` of the context attachment routes. */
export const RepoIdQuery = z.object({ repoId: z.string().uuid() });
export type RepoIdQuery = z.infer<typeof RepoIdQuery>;

/** `?path=` of the context file route. */
export const ContextFileQuery = z.object({ path: z.string().min(1) });
export type ContextFileQuery = z.infer<typeof ContextFileQuery>;
