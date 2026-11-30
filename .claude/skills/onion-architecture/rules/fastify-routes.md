# Fastify: the delivery ring

Fastify is a delivery mechanism. Fastify's own encapsulation model already treats routes as
plugins that see only what their context exposes, so let that boundary be the architectural one too:
Fastify types stop at `routes.ts`.

## A route does three things

1. **Parse** input with Zod through the type provider (`schema.params / querystring / body`). Never call
   `Schema.parse(req.body)` by hand, because the provider already did, and it reports a failure as a 422 envelope.
2. **Call** one service method (logic lane) or one repository method plus a mapper (CRUD lane), passing
   plain values: `workspaceId` from `getContext(container, req)`, plus the parsed params and body.
3. **Return** the DTO. Status codes beyond 200 are set here (`reply.code(201)`), not in the service.

```ts
// modules/<name>/routes.ts
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ThingsService } from './service.js';

export default async function thingsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new ThingsService(container);

  app.get('/things/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.get(workspaceId, req.params.id); // throws NotFoundError → 404 via the global handler
  });
}
```

## Errors

- Services, repositories and adapters throw `AppError` subclasses from `platform/errors.ts`
  (`NotFoundError`, `ValidationError`, `ExternalServiceError`, `ConfigError`). These carry a code and a status but
  no Fastify types, so the inner rings stay transport-neutral.
- The **only** place that turns errors into HTTP is `app.setErrorHandler` in `app.ts`. Don't add
  per-route try/catch that rebuilds the envelope.
- Need a new kind of error (for example, a conflict)? Add a subclass in `platform/errors.ts`; don't throw a raw object.

## Must not

- Import `drizzle-orm` or `db/schema`, or call `container.db` (enforced: `routes-no-drizzle`).
- Hold business rules. If an `if` encodes product behaviour, it belongs in a service or domain function.
- Pass `req`, `reply` or `app` into a service. Extract the values first. (`getContext` is the delivery-side
  helper that reads tenancy from the request; services receive `workspaceId`.)
- Decorate the Fastify instance with services. Construct them from `container` inside the plugin;
  `app.container` is the single decoration.

## Still applies (from server/AGENTS.md)

- New module = `modules/<name>/routes.ts` default export + one line in `modules/index.ts`.
- Expensive routes set `config: { rateLimit: { max, timeWindow } }`.
- Relative imports use the `.js` extension.
