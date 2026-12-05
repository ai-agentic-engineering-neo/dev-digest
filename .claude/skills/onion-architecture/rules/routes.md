# Routes — the application layer

Fastify route handlers are the **application services** of this codebase. They translate HTTP ↔ domain and orchestrate one use case per endpoint. They do not hold business rules.

## The shape

```ts
// modules/pulls/routes.ts
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Container } from '../../platform/container.js';
import { PullsService } from './service.js';
import { PullsRepository } from './repository.js';

const ImportPullBody = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  number: z.number().int().positive(),
});

export const pullsRoutes =
  (container: Container): FastifyPluginAsyncZod =>
  async (app) => {
    const service = new PullsService(
      await container.github(),
      new PullsRepository(container.db),
    );

    app.post('/pulls/import', { schema: { body: ImportPullBody } }, async (req) => {
      const row = await service.importPull(req.body.owner, req.body.repo, req.body.number);
      return { id: row.id };
    });
  };
```

- Zod schema parses the body **before** the handler runs (via `fastify-type-provider-zod`). Invalid input → 422.
- Handler is three lines: call the service, shape the response.
- No `db`, no `octokit`, no business rule inside the route.
- Service is constructed from the container; adapters come injected.

## Zod schemas as the DTO boundary

Zod is the edge contract. Everything the outside world sends crosses it; everything the outside world sees crosses it back.

- Define request/response schemas in `@devdigest/shared` when the client needs them (shared between `server` and `client`). Route-local schemas stay in `routes.ts`.
- Infer domain-facing types with `z.infer<typeof ImportPullBody>` — never retype by hand.
- Outputs: declare a response schema and serialize through it. This is both a performance win (Fastify fast-JSON-stringify) and a safety net (nothing accidental leaks).
- `additionalProperties: false` on objects (default for Zod `.strict()`) — reject unexpected input.

## What routes may do

- Parse / validate input (Zod).
- Pull adapters off the container.
- Call one service method.
- Set status codes, stream SSE (`fastify-sse-v2`), apply rate limits.
- Map the service result to a response DTO.

## What routes must NOT do

- `db.select(...)`. Push into a repository.
- Loop through records and compute scores. Push into a service.
- Choose which LLM to use based on request payload shape. That is domain policy — belongs in the service.
- `new OctokitGitHubClient(token)`. Only the container constructs.

## Error handling

- Throw `AppError` (`server/src/platform/errors.ts`) with a status code. The shared error handler maps to HTTP.
- Zod parse failures are caught by the type provider → 422 automatically.
- Do not catch SDK-specific errors in the route. Adapters should have already converted them to domain / `AppError`.

## Rate limiting and perimeter concerns

Rate-limits, CORS, helmet, local-only guard — these are **Fastify plugins**, registered in `app.ts`. They are part of the infrastructure ring; they do not belong in domain or service code. Routes may declare per-endpoint rate limits in their config.

## SSE for run traces

`GET /runs/:id/events` streams run events via `fastify-sse-v2`. Follow the same discipline: the route turns an iterable from the service into SSE frames; the service does not know it is being streamed.

## Checklist before merging a new route

- [ ] Body / params / query have a Zod schema (via `fastify-type-provider-zod`).
- [ ] Response has a Zod schema (optional but encouraged).
- [ ] Handler body is < ~15 lines of orchestration.
- [ ] No `drizzle-orm` import, no adapter SDK import.
- [ ] Service constructed from `container` or injected via the plugin.
- [ ] Test uses `app.inject(...)` with a container built from `ContainerOverrides` (fakes).
