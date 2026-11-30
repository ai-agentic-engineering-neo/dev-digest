# Fastify = presentation + composition

Fastify is a delivery mechanism. Nothing below `routes.ts` may know it exists.

## Routes

- Thin: validate through route `schema: { params, body }` (`fastify-type-provider-zod`) → call service → return DTO. See `fastify-best-practices` for the API itself.
- Get the request context via `getContext` (`modules/_shared/context.ts`) and pass plain values to the service; do not pass `req`/`reply` into services.
- Map errors by throwing `AppError` subclasses (`platform/errors.ts`); the shared handler turns them into status codes. Services never set HTTP status codes.
- Streaming/SSE: the route owns the transport (`platform/sse.ts`); the service emits domain events through the run bus.

```ts
// good: route only adapts HTTP <-> service
const service = new AgentsService(app.container);   // service gets the container, not `new` adapters

app.post('/agents', { schema: { body: CreateAgentBody } }, async (req) => {
  const { workspaceId, userId } = await getContext(app.container, req);
  return service.create(workspaceId, userId, req.body);
});
```

## Composition root

- `platform/container.ts` is the only place that constructs adapters and repositories (`new …`). Tests build a `Container` with `overrides` to inject mocks.
- `modules/index.ts` is a static registry: a new module must be registered there (no autoload).
- Fastify's plugin system is a lightweight DI/encapsulation mechanism (Snyk); this repo already uses an explicit `Container` instead, so do not add `@fastify/awilix` or a second DI style.

## Do / don't

| Do | Don't |
|---|---|
| Service factory/class receives `container` or explicit ports | Import `fastify` types in `service.ts` |
| Keep route files free of SQL and branching business rules | `import { eq } from 'drizzle-orm'` in `routes.ts` |
| Read secrets via `container.secrets` | `process.env.X_KEY` anywhere outside `platform/config.ts` |
| Decorate/registered plugins only for cross-cutting HTTP concerns (cors, helmet, rate-limit) | Hide business dependencies in `app.decorate` |
