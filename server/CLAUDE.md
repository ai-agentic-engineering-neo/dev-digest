# server — `@devdigest/api`

Fastify API on `:3001`: imports repos and PRs, indexes repos (`repo-intel`), stores agents, runs reviews.

## Stack
Fastify 5 · fastify-type-provider-zod 4 · Drizzle ORM 0.45 + postgres.js · p-queue 8 · fastify-sse-v2 ·
@ast-grep/napi · dependency-cruiser · graphology · vitest 2 + testcontainers

## Commands (run from `server/`)
- Dev: `pnpm dev` · Typecheck: `pnpm typecheck` · Build: `pnpm build`
- DB: `pnpm db:migrate` · `pnpm db:seed` (idempotent) · new migration after schema edit: `pnpm db:generate`
- Unit tests, no Docker: `pnpm exec vitest run --exclude '**/*.it.test.ts'`
- Integration tests, needs Docker: `pnpm exec vitest run .it.test`

## Where things live
- Onion migration in progress (`specs/onion-migration.md`, skill `onion-architecture`): modules move to `domain/ application/ infrastructure/ http/` rings.
- `src/modules/<name>/`: legacy flat `routes.ts` → `service.ts` → `repository.ts`, plus `index.ts` factory `createXModule(deps)` → `{ routes, facade?, registerJobs? }`.
- `src/composition.ts`: app composition root. Builds every module, wires facades, registers job handlers, route order; exposed as `app.modules`.
- `src/kernel/`: innermost ring, imports nothing: `errors.ts` (code-only `AppError`), `ids.ts`, `ports.ts`, `source-scope.ts` (parsed extensions, shared by adapters and repo-intel). `src/http/error-status.ts`: `ErrorCode` → HTTP status.
- `src/platform/container.ts`: adapters + runtime only (db, jobs, runBus, git, github, llm …); never imports `modules/`.
- `src/platform/`: config, JobRunner, SSE run bus, run logger, price book. `platform/errors.ts` is a re-export shim of kernel.
- `src/adapters/`: outside world (llm, github, git, ast-grep, ripgrep, tokenizer, secrets). Test doubles: `adapters/mocks.ts`.
- `src/db/schema/`: Drizzle tables, one file per domain. `src/db/migrations/`: generated SQL.
- `src/vendor/shared/`: Zod contracts (`@devdigest/shared`). `reviewer-core` compiles against this copy.

## Conventions (non-default)
- Validate routes with zod `schema: { params, body }` via `withTypeProvider<ZodTypeProvider>()`. Do not call `.parse(req.body)` by hand.
- Throw `AppError(code, message, details?)` / `NotFoundError` / `ConfigError` — never a status. A new code needs an entry in `src/http/error-status.ts`. The handler in `app.ts` builds the `{ error: { code, message } }` envelope.
- Cross-module access goes through another module's facade from its `index.ts`, passed in by `src/composition.ts`. Only composition and module `index.ts` import another module's `index.ts`.
- Layer rules: `pnpm arch:check` (dependency-cruiser, CI). `pnpm arch:baseline` only to SHRINK `.dependency-cruiser-known-violations.json`.
- Every query is scoped by `workspaceId` from `getContext(container, req)`.
- Unit tests stay hermetic: inject doubles through `buildApp({ overrides })` (adapters, plus the `repoIntel` facade), with no real keys or network.
- A test that imports `test/helpers/pg.ts` MUST be named `*.it.test.ts`, otherwise the CI split breaks.
- New feature module = `modules/<name>/` rings + `index.ts` factory + one entry in `src/composition.ts`. Do not edit other modules for it.

## Gotchas
- Migrations do NOT run on boot. A `relation does not exist` error means `pnpm db:migrate` was not run.
- Reviews run fire-and-forget from `ReviewService.runReview` (not through JobRunner). Clone and index jobs DO go through JobRunner.
- Job handlers are registered by each module's `registerJobs`, called by `composition.ts` before routes. `enqueue` for an unregistered kind throws.
- One API instance per DB is assumed: `running` runs are reaped as stale on boot.
- Secrets come only from `SecretsProvider` (`~/.devdigest/secrets.json`, then `process.env`). They are never in the DB or `AppConfig`.
- After saving a key, call `container.invalidateSecretCaches()`. Providers are cached.
- Never clone from a URL taken from a payload: rebuild it from a validated `owner/name`.
- Drizzle errors carry the statement parameters: wrap writes of author or model content before they can reach a log (`modules/intent/infrastructure/intent-store.error.ts`).
- ZodError is detected by shape as well as `instanceof`, because the shared and api copies of zod can differ.
- `platform/model-router.ts` and `adapters/depgraph/index.ts` contain a raw NUL byte: plain `grep` treats them as binary and prints nothing. Use `grep -a`.

## Do not touch
- Applied migrations and `src/db/migrations/meta/`: generate a new migration instead.
- `src/vendor/shared/` without mirroring the change into `client/src/vendor/shared/`.
- Host/Origin guard in `app.ts` and `platform/local-only.ts`: it protects an unauthenticated API from DNS rebinding.

## Documentation (open when relevant)
- API map, request/DI flow, env vars, review-context notes → `README.md`
- Indexer pipeline and `repoIntel.*` facade → `src/modules/repo-intel/README.md` · its pitfalls → `src/modules/repo-intel/insights.md`
- Test conventions → `../TESTING.md`
- Deep dives → `docs/` · Feature specs → `specs/` · Known pitfalls → `insights.md`
