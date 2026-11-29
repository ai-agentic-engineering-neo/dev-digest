# Fastify: the http ring and wiring

Library syntax (hooks, plugins, logging) → `fastify-best-practices`. This file fixes *where* things go.

## Thin handler: parse → one use case → DTO

```ts
// modules/pulls/http/routes.ts
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { AuthProvider } from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import { asPullRequestId } from '../domain/pull.js';
import type { GetPullDetail } from '../application/get-pull-detail.js';
import { PrDetailResponse } from './schemas.js';
import { toPrDetailDto } from './pull.dto.js';

export interface PullsHttpDeps {
  auth: AuthProvider;
  getPullDetail: GetPullDetail;
}

export function pullsRoutes(deps: PullsHttpDeps): FastifyPluginAsync {
  return async (appBase) => {
    const app = appBase.withTypeProvider<ZodTypeProvider>();

    app.get(
      '/pulls/:id',
      { schema: { params: IdParams, response: { 200: PrDetailResponse } } },
      async (req) => {
        const { workspaceId } = await getContext(deps.auth, req);
        const detail = await deps.getPullDetail.execute({ workspaceId, pullId: asPullRequestId(req.params.id) });
        return toPrDetailDto(detail);
      },
    );
  };
}
```

Rules:
- A handler calls **exactly one** use case. Two calls means a missing use case: create it.
- No `container`, no `drizzle-orm`, no `t.*` tables, no `if` on business state in a handler.
- Request context comes from the `AuthProvider` port passed in by the module factory
  (`getContext(auth, req)`); `_shared/context` MUST NOT need `Container` once migrated.
- Validation only via `schema: { params, querystring, body, response }` + `ZodTypeProvider`.
  NEVER `.parse(req.body)` by hand.
- Every route declares a `response` schema: it stops domain objects or rows leaking into JSON. A
  serialization failure already becomes a generic 500 in `setErrorHandler`.
- SSE/streaming routes still call one use case; the use case subscribes via the `RunEvents` port or returns
  an `AsyncIterable`; the route only pipes it to `reply.sse`.
- Migration is move-only: route paths, response shapes and error codes MUST stay identical.

## Plugins and encapsulation

- Each module's `routes` is an **encapsulated** plugin (no `fastify-plugin` wrapper).
- `fastify-plugin` (`fp`) only for app-wide infrastructure (db, container, `app.modules`, security headers).
- Do not hang services on `decorateRequest` with reference values (Fastify 5 rejects shared references).
  Dependencies reach routes through the factory closure.

## Errors: code in `kernel`, status in `src/http/error-status.ts`

Domain and application throw `kernel/errors` classes. They carry a `code`, never a status.

```ts
// domain or application
import { AppError, NotFoundError } from '../../../kernel/errors.js';
throw new NotFoundError('Repo not found');                       // code 'not_found'
throw new AppError('invalid_repo_url', 'Not a GitHub repo URL'); // code only
```

```ts
// src/http/error-status.ts — the ONLY place that knows statuses
import { AppError, type ErrorCode } from '../kernel/errors.js';

export const ERROR_STATUS: Record<ErrorCode, number> = {
  not_found: 404,
  validation_error: 422,
  external_service_error: 502,
  config_error: 500,
  invalid_repo_url: 400,
  invalid_run_request: 400,
  invalid_action: 400,
  github_comment_failed: 400,
};

export function statusFor(err: unknown): number {
  if (err instanceof AppError) return ERROR_STATUS[err.code] ?? 400; // unknown AppError code → 400
  return 500;                                                        // anything else → 500
}
```

```ts
// app.ts setErrorHandler (after the zod / serialization branches it already has)
if (err instanceof AppError) {
  reply.status(statusFor(err)).send({ error: { code: err.code, message: err.message, details: err.details } });
  return;
}
```

- New code = add it to `ErrorCode` **and** `ERROR_STATUS` in the same change; `Record<ErrorCode, number>`
  makes `tsc` fail if the map misses one.
- Envelope `{ error: { code, message, details } }` is unchanged.
- NEVER `reply.status(4xx)` from business code, never a status argument on `AppError`.
- During migration `platform/errors.ts` is a re-export shim of `kernel/errors.ts`; new imports MUST use
  `kernel/errors` directly.

## Job handlers: `registerJobs`

- A module that owns job kinds returns `registerJobs(jobs)` from `createXModule`; `src/composition.ts`
  calls each one once at boot. NEVER register jobs as a side effect of route registration (today
  `repos/routes.ts` and `repo-intel/routes.ts` do; `enqueue` throws for an unregistered kind).
- The handler body is parse payload → one use case:
  `jobs.register(CLONE_JOB_KIND, (p) => cloneRepo.execute(parseClonePayload(p)))`.
- Use cases enqueue through the `JobQueue` port from `kernel/ports`, never `JobRunner` directly.

## Registration: `composition.ts` + `app.modules`

```ts
// src/composition.ts (sketch)
export function composeModules(c: Container) {
  const agents = createAgentsModule({ db: c.db });
  const realRepoIntel = createRepoIntelModule({ db: c.db, git: c.git, depgraph: c.depgraph, tokenizer: c.tokenizer });
  // ContainerOverrides.repoIntel keeps tests green: swap only the facade other modules consume
  const repoIntel = { ...realRepoIntel, facade: c.overrides.repoIntel ?? realRepoIntel.facade };
  const pulls = createPullsModule({ db: c.db, auth: c.auth, github: () => c.github() });
  const reviews = createReviewsModule({ db: c.db, auth: c.auth, agents: agents.facade, repoIntel: repoIntel.facade, runEvents: c.runBus });
  // ...repos, settings, workspace, polling (polling gets pulls.facade)
  const modules = { agents, repoIntel, pulls, reviews /* ... */ };
  for (const m of Object.values(modules)) m.registerJobs?.(c.jobs);
  return modules;
}
// app.ts: const modules = composeModules(container); app.decorate('modules', modules);
//         for (const m of Object.values(modules)) await app.register(m.routes);
```
