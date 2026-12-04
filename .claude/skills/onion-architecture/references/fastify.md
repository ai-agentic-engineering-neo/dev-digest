# Fastify as the driving adapter

Fastify is a **detail**: the delivery mechanism. Routes translate HTTP into use-case calls and
results back into HTTP. Mechanics (hooks, schemas, serialization) are in `fastify-best-practices`.

## A route handler, in four steps

```ts
// modules/reviews/http/routes.ts (or modules/<m>/routes.ts in a flat module)
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import { ReviewsService } from '../application/reviews.service.js';

export default async function reviewsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;

  // Composition for this module: narrow ports in, nothing else.
  const service = new ReviewsService({
    findings: container.reviewRepo,          // implements FindingsRepository
    uow: container.unitOfWork,
    clock: () => new Date(),
  });

  app.post('/findings/:id/accept', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);    // 2. context
    const finding = await service.actOnFinding(                  // 3. use case
      workspaceId, req.params.id, 'accept');                     // 1. params already validated by schema
    return { finding: toFindingDto(finding) };                   // 4. map to DTO
  });
}
```

Rules:
- **Validate with the route schema** (`params`, `body`, `querystring`) via
  `fastify-type-provider-zod`. Never `Schema.parse(req.body)` in a handler (server convention;
  the one exception is the tolerant `RunRequest` body, documented in place).
- **No persistence in routes**: no `drizzle-orm`, no `src/db/**`, no repository import
  (`http-does-not-touch-persistence`).
- **No business branching**: `if (pr.status === 'merged') …` belongs in a use case.
  Branching on HTTP concerns (SSE vs JSON, rate limits) is fine.
- **Return DTOs**, not domain objects with internals and not DB rows. Mapping lives in
  `http/dto.ts` only when the domain type differs from the contract type in `@devdigest/shared`.
- **Rate limits, SSE, auth context** are HTTP concerns and stay here. SSE streams bridge a
  `RunEvents` port (fed by the use case) to `reply.sse`.

## Plugins = modules = composition points

- Each module exports one plugin, registered statically in `src/modules/index.ts`. Static
  registration is deliberate (portable across tsx, the bundler and vitest). Don't switch to
  autoload.
- `register` creates an **encapsulated child context**: decorators added inside don't leak to
  parents or siblings (Fastify Plugins Guide). Use `fastify-plugin` only for things that must
  be shared app-wide (the app does this for `container`).
- The plugin function is where the module composes its services from `app.container`. That is
  outer-ring code, so it may know the `Container`. The service it builds may not.

## Errors → HTTP

- The core throws named errors (`FindingNotFound extends NotFoundError`). The single
  `app.setErrorHandler` in `app.ts` maps them, along with Zod validation errors (422) and
  serialization errors (500), to `{ error: { code, message, details } }`.
- Routes don't catch errors just to pick a status. They catch only when the HTTP behaviour
  differs (e.g. an SSE stream that must close cleanly).
- Don't leak internals: the error handler already hides serialization failures. Keep messages
  user-safe.

## Testing routes

`app.inject()` boots all plugins and exercises the route without a port (Fastify Testing
guide). Build the app with `ContainerOverrides` to inject mock adapters. Route tests check
wiring and HTTP mapping (status, envelope, schema rejection), not business rules: those are
tested on the domain and use case directly. See [testing.md](testing.md).
