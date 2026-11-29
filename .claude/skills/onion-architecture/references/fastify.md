# Fastify as the driving adapter

Fastify is the delivery mechanism. It **tells** the application what to do and must not contain the application.

## Thin route (OA-F1)

The reference module is `modules/pulls/routes.ts`:

```ts
export default async function pullsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.pulls;            // wired in the composition root, not here

  app.get('/repos/:id/pulls', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.listForRepo(workspaceId, req.params.id);
  });

  app.post('/pulls/:id/comments', { schema: { params: IdParams, body: PrCommentInput } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.createComment(workspaceId, req.params.id, req.body);
  });
}
```

Constructing the service (and its repository) inside `routes.ts` fails `oa-routes-thin`: routes may not import a repository. Wire it as a container getter instead.

A route handler does exactly four things:

1. Validate with Zod from `@devdigest/shared` via `schema` (never `X.parse(req.body)`).
2. Resolve tenancy with `getContext()`.
3. Call **one** service method.
4. Pick the status code and return a DTO.

Red flags in a handler: `container.db`, `import … from 'drizzle-orm'`, `import * as t from '../../db/schema.js'`, loops that write rows, `try/catch` that builds an error body, calls to `container.github()` that orchestrate data.

## Plugin encapsulation (OA-F2)

- `register` creates a new context. Decorators, hooks and plugins added inside a module do not leak to siblings or to the parent. That is why each `modules/<m>/routes.ts` is a plugin.
- App-wide infrastructure is declared **at the root** in `app.ts`: `app.decorate('container', container)`, `setErrorHandler`, helmet, CORS, rate limit, SSE. The error handler is registered before modules so encapsulated plugins inherit it.
- To share something infrastructural across modules, decorate it at the root (or wrap it in `fastify-plugin`). Don't let one module decorate the instance for another: put it in the container instead.
- Modules are registered statically in `modules/index.ts` (no autoload) so tsx, the bundler and vitest share one code path.

## Decorators

- `app.container` is the only app-level decorator modules rely on.
- Per-request state uses `decorateRequest` with a primitive or `null` plus an `onRequest` hook. Never decorate a request with a shared object reference: Fastify v5 throws.
- `getDecorator<T>()` and `decorate(name, value, dependencies)` fail at boot if a dependency is missing. Prefer that over runtime `undefined` checks.

## Hooks (OA-F3)

Allowed: auth and context, rate limit, request logging, headers. Not allowed: "if PR is closed then…". That is a use case.

## Errors (OA-F4)

Services throw `AppError` subclasses. The root `setErrorHandler` in `app.ts` maps them, plus Zod validation (422) and response-serialization failures (500), to `{ error: { code, message, details } }`. Routes don't `reply.status(4xx).send({…})` by hand.

## Jobs and SSE (OA-F5)

`container.jobs.register(KIND, handler)` is a driving adapter: the payload is input, and the handler calls a service method (`service.runCloneJob(payload)`). The SSE `runBus` is an output channel the use case publishes to. Neither may query tables directly.

## Sources

- Fastify, [Plugins Guide](https://fastify.dev/docs/latest/Guides/Plugins-Guide/) and [Decorators](https://fastify.dev/docs/latest/Reference/Decorators/)
- NearForm, [Complete Guide to the Fastify Plugin System](https://nearform.com/blog/complete-guide-fastify-plugin-system)
- Eomm, [Fastify encapsulation](https://www.github.com/Eomm/blog-posts/blob/master/posts/bonus-fastify-encapsulation.md)
- Snyk, [Fastify plugins (plugins as lightweight DI)](https://snyk.io/blog/fastify-plugins-for-backend-node-js-api/)
