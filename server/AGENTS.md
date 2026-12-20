# server/ — `@devdigest/api`

- Fastify 5 API + Drizzle ORM over Postgres 16 (pgvector).
- Hosts the repo-intel indexer (`src/modules/repo-intel/`).
- Runs reviews by calling `reviewer-core`.
- Read `./INSIGHTS.md` before working here.

## Commands

```sh
pnpm dev                       # tsx watch, :3001
pnpm typecheck
pnpm check:layers              # Onion Architecture import rules
pnpm test                      # unit + integration
pnpm exec vitest run --exclude '**/*.it.test.ts'    # unit only, no Docker
pnpm exec vitest run .it.test                        # integration only (testcontainers)
pnpm db:generate               # after editing src/db/schema/*.ts
pnpm db:migrate                # NOT run on boot
pnpm db:seed                   # idempotent; required — the API fails without the seeded user/workspace
```

## Where things live

- `src/app.ts`: plugins, guards, error handler, module registration. `src/server.ts`: entrypoint.
- `src/modules/<name>/`: `routes.ts` → `service.ts` → `repository.ts`, plus `helpers.ts` and `constants.ts`. New modules also have `types.ts`, `ports.ts` and `wiring.ts`.
- `src/platform/`: DI container, job runner, SSE run bus, config, errors.
- `src/adapters/`: LLM, GitHub, git, ast-grep, depgraph, secrets, auth; test doubles in `mocks.ts`.
- `src/db/schema/*.ts`: Drizzle tables. `src/db/migrations/`: generated SQL.

## Conventions

- **New module:**
  1. Add `modules/<name>/routes.ts` exporting a default Fastify plugin.
  2. Add one import + one entry in `src/modules/index.ts` (static on purpose — no autoload).
- **Routes:**
  - use `app.withTypeProvider<ZodTypeProvider>()` and declare zod `params`/`body` schemas
  - don't hand-parse `req.body` in new routes (`POST /pulls/:id/review` is a legacy exception)
  - scope every query by `workspaceId` from `getContext(container, req)`
  - add a tight per-route `rateLimit` to any endpoint that triggers LLM or GitHub fan-out
- Throw `AppError` subclasses (`src/platform/errors.ts`); the global handler maps them to status codes.
- Get external services through `Container` getters (in new code, only in `wiring.ts`), never construct adapters directly — tests swap them via `ContainerOverrides`.
- Read secrets only via `container.secrets` (`SecretsProvider`), never `process.env`. After saving a key, call `container.invalidateSecretCaches()`.
- Long work (clone, index) goes through `container.jobs.enqueue`; review runs stream progress via `container.runBus`.
- ESM: relative imports carry the `.js` extension (`./service.js`).
- A test that imports `test/helpers/pg.ts` **must** be named `*.it.test.ts`.

## Gotchas

- `src/platform/{prompt,grounding,structured}.ts` are re-export shims — edit the real code in `reviewer-core/src/`.
- Reviews run fire-and-forget in-process. On boot, `app.ts` reaps orphaned `running` runs. This assumes a single API instance.
- Repo-intel facade methods must degrade (return empty) rather than throw — reviews rely on it.
- Clone jobs rebuild the URL from validated owner/name; never clone a stored URL or embed the token in it.
- pgvector columns are fixed at 1536 dims (OpenAI `text-embedding-3-small`).

## Do not touch without asking

- Existing files in `src/db/migrations/` — generate a new migration instead.
- `src/platform/local-only.ts`, CORS/helmet setup and `API_HOST` defaults (security hardening).
- Empty milestone tables in `src/db/schema/` — they're intentional.

## Use when

- Adding or changing a module, route, service, repository or adapter → use the `onion-architecture` skill, then run `pnpm check:layers`
- Routes, DI/adapters, env vars, what goes into the review prompt → read `README.md`
- Review runs: statuses, background work, live log, restarts → read `docs/review-run-lifecycle.md`
- Queries or deletes on runs, reviews or findings → read `docs/data-model.md`
- Changing a PR list column or status → read `specs/pr-list.md`
- Indexing, repo map, file rank, `repoIntel.*` facade → read `src/modules/repo-intel/README.md`
- A `modules/reviews/` change that affects the engine call → read `../reviewer-core/README.md`
- Refactoring existing backend code → read `docs/refactoring-backlog.md`
- Adding a test suite or changing the unit/integration split → read `../TESTING.md`
