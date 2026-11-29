---
name: onion-architecture
description: "Onion Architecture rules for the DevDigest backend (server/: Fastify 5, Drizzle ORM 0.45 + postgres.js, fastify-type-provider-zod with Zod 3, OpenAI/Anthropic SDKs, octokit, simple-git). Decides which ring code belongs to and what it may import: domain rules, application use cases and ports, Drizzle repositories, adapters for external services, thin Fastify routes with Zod request and response schemas, module composition, errors, transactions and tests per ring. Enforced by `pnpm lint:arch` (dependency-cruiser). Use this skill whenever you create, move, split or review files under server/src: adding an endpoint, a service or use case, a repository or query, an adapter or port, a background job, a contract, or deciding where a function or type belongs, even if the user never says 'architecture', 'layers' or 'onion'. Not for Fastify API details, Drizzle query syntax, Postgres schema design or Zod API: those are fastify-best-practices, drizzle-orm-patterns, postgresql-table-design and zod."
metadata:
  version: "1.0.0"
  updated: "2026-11-29"
  scope: "server/ only"
---

# Onion Architecture: DevDigest server

This skill answers one question for `server/src`: **which ring does this code belong to, and what may it import?**
Sources and decisions are in [README.md](README.md); code templates are in [examples.md](examples.md).

Out of scope (use the linked skill instead): Fastify hooks, plugins, serialization details
([fastify-best-practices](../fastify-best-practices/SKILL.md)); query syntax, relations, migrations
([drizzle-orm-patterns](../drizzle-orm-patterns/SKILL.md)); tables, indexes, types
([postgresql-table-design](../postgresql-table-design/SKILL.md)); schema API ([zod](../zod/SKILL.md)).
`reviewer-core/` and `client/` have their own rules.

## Before you place anything

1. Read [server/CLAUDE.md](../../../server/CLAUDE.md) and [server/INSIGHTS.md](../../../server/INSIGHTS.md).
2. Look for an existing home: a port in `src/vendor/shared/adapters.ts`, an adapter in `src/adapters/`, a
   repository method, a contract in `src/vendor/shared/contracts/`, a pure helper in reviewer-core. Duplicates
   are how drift starts (the PR upsert already exists twice, in `pulls/routes.ts` and `polling/routes.ts`).
3. Review logic (prompting, grounding, scoring a review) belongs in `reviewer-core`; the server wires and persists it.
4. Then use the rings and the placement table below. Run `pnpm lint:arch` before you finish.

## The rings

Source code dependencies point **inward only**. An inner ring never names anything from an outer ring
(Palermo: "Direction of coupling is toward the center"; Martin: "source code dependencies can only point inwards").
Inner rings define interfaces; outer rings implement them.

```
           ┌──────────────────────────────────────────────────────────┐
           │ HTTP            routes.ts        (Fastify, Zod schemas)   │
           │ Infrastructure  repository.ts    (Drizzle)  src/adapters/ │
           │   ┌──────────────────────────────────────────────────┐   │
           │   │ Application   service.ts, ports.ts               │   │
           │   │   ┌──────────────────────────────────────────┐   │   │
           │   │   │ Domain    domain.ts                      │   │   │
           │   │   │ + shared kernel: @devdigest/shared types │   │   │
           │   │   └──────────────────────────────────────────┘   │   │
           │   └──────────────────────────────────────────────────┘   │
           └──────────────────────────────────────────────────────────┘
  Composition: modules/<m>/module.ts builds the module from the Container (the only place that knows everything)
```

The onion is **sliced per feature** (Drotbohm, "Sliced Onion"): each `src/modules/<feature>/` holds its own rings.
There are no global `domain/` or `infrastructure/` folders.

| Ring | Lives in | May import | Must not import |
|---|---|---|---|
| Domain | `modules/<m>/domain.ts` (or `domain/`) | `@devdigest/shared` types, `@devdigest/reviewer-core` pure functions, `platform/errors`, other domain files | Fastify, Drizzle, `postgres`, SDKs, `src/db`, `src/adapters`, other `platform/*`, any outer file of the module |
| Application | `modules/<m>/service.ts` (or `application/`), `modules/<m>/ports.ts` | Domain, ports (`ports.ts`, `vendor/shared/adapters.ts`, `import type` of a port next to its adapter), `platform/errors` | `src/db`, Drizzle, Fastify, SDKs, concrete adapters, `repository.ts`, `routes.ts`, `module.ts`, `platform/container` |
| Infrastructure | `modules/<m>/repository.ts` (or `repository/`, `*.repo.ts`); `src/adapters/*`; `src/db/*` | Drizzle, `src/db`, SDKs, domain, ports | `routes.ts`, Fastify; adapters and db never import `src/modules` |
| HTTP | `modules/<m>/routes.ts` (or `routes/`) | Application (via `module.ts`), domain, contracts, `_shared/{context,schemas}` | `src/db`, Drizzle, `postgres`, repositories, SDKs |
| Composition | `modules/<m>/module.ts`, `app.ts`, `modules/index.ts` | everything in the module, `Container` | — (nothing imports `module.ts` except the module's routes) |

Skipping a ring inward is allowed (a route may import a domain function or type; Palermo, Graça, Drotbohm).
Pointing outward never is.

Shared rings outside the modules:

- `src/vendor/shared` (`@devdigest/shared`): the shared kernel. Zod contracts and cross-module ports
  (`LLMProvider`, `GitHubClient`, `GitClient`, `CodeIndex`, `Embedder`, `AuthProvider`, `SecretsProvider`).
  Any ring may import it.
- `src/adapters/*`: implementations of ports. Infrastructure.
- `src/db/*`: schema, client, migrations, seeds. Innermost infrastructure: imports nothing from modules,
  adapters or platform.
- `src/platform/*`: cross-cutting infrastructure (config, jobs, SSE bus, errors, resilience, container).
  It never imports `src/modules`.
- Another module: only through its `index.ts` public API (like `modules/repo-intel/index.ts`), never its internals.

## Where does X go?

| You are adding | Put it in | Notes |
|---|---|---|
| A business rule or calculation (score, severity rollup, status, eligibility) | `modules/<m>/domain.ts` | Pure: data in, data out. Test it without mocks. Review logic → reviewer-core instead. |
| A use case (an operation the API offers) | A method on the service class in `modules/<m>/service.ts` | Orchestrates domain + ports. Owns the transaction boundary. |
| An interface the use case needs for storage | `modules/<m>/ports.ts` (`interface XRepository`) | Shaped by what the use case needs, not by Drizzle's API (Sairyss: ports "fit the Domain needs"). |
| A port for an external service used by several modules | `src/vendor/shared/adapters.ts` | Changing it: follow the root rule on the duplicated `vendor/shared`. |
| A port only one module needs | `modules/<m>/ports.ts` | |
| Database queries | `modules/<m>/repository.ts` (`class DrizzleXRepository implements XRepository`) | Split by aggregate when large: `repository/<aggregate>.repo.ts` (see `reviews/repository/`). |
| Mapping a DB row to a domain/contract object | Private function in the repository (`rowToX`) | Rows (`$inferSelect`, `db/rows.ts` types) never leave the repository. |
| A client for an external system (HTTP API, CLI, SDK) | `src/adapters/<name>/` implementing a port | Add a fake to `src/adapters/mocks.ts`. |
| An endpoint | `modules/<m>/routes.ts` | `schema: { params, querystring, body, response }`. Calls one use case. |
| Request/response shape | Zod contract in `src/vendor/shared/contracts/` (API-wide) or the route file (route-local params) | Both copies of `vendor/shared` (root CLAUDE.md). DTO types come from `z.infer`, not hand-written interfaces. |
| Mapping a domain object to a response DTO | `toXDto` next to the routes (`routes.ts` or `modules/<m>/dto.ts`) | Usually identity today, because contracts double as domain types. |
| Wiring (which repository/adapters a service gets) | `modules/<m>/module.ts` → `makeXModule(container)` | One service instance per module. |
| A background job handler | Use case method in `service.ts`; registration in `module.ts` | The job payload is a contract-like type in `service.ts` or `domain.ts`. |
| A route-local constant | `modules/<m>/constants.ts` | Cross-module constants go through the owning module's `index.ts`. |
| A new error | Throw an existing class from `platform/errors.ts` with a specific `code` | Do not add new classes with an HTTP `statusCode`. |
| A new module | `modules/<m>/` + one entry in `modules/index.ts` | Start with only the files you need. |

## Module anatomy

```
modules/<feature>/
├── routes.ts        # HTTP ring: Fastify plugin, Zod schemas, calls the service, maps to DTO
├── module.ts        # composition: makeXModule(container) → { service }
├── service.ts       # application ring: use cases; constructor takes narrow deps
├── ports.ts         # application ring: interfaces the service needs (XRepository, other ports)
├── domain.ts        # domain ring: types, pure rules (+ domain.test.ts)
├── repository.ts    # infrastructure: Drizzle implementation of the XRepository port
├── constants.ts     # optional
└── index.ts         # optional: public API for other modules (types, the service type, constants)
```

Small modules keep one file per role. When a role outgrows one file, turn it into a folder with the same name
(`domain/`, `application/`, `repository/`); the import rules follow the folder. Do not create empty files.

## Tool rules

### Fastify (HTTP ring and composition)

- **Thin routes.** A handler resolves the request context (`getContext`), calls one use case and returns a DTO.
  No queries, no loops over data, no business decisions. `repos/routes.ts` is the model; `pulls/routes.ts` is
  the anti-pattern.
- **Schemas on every route**: `params`, `querystring`, `body` and **`response`** through
  `appBase.withTypeProvider<ZodTypeProvider>()` (the provider types do not propagate globally; Fastify
  Type Providers docs). Response schemas make serialization strip unknown fields, so internal data cannot
  leak. No route has them yet; add them to every new or changed route. Never `X.parse(req.body)` by hand.
- `app.decorate` holds only `container`. Do not decorate services or repositories onto the instance.
- One error handler (`app.ts`) maps errors to HTTP. Routes do not `try/catch` to set status codes; they throw.
- Build the module in the plugin: `const { service } = makeXModule(app.container);`, not `new XService(...)`.
- `buildApp()` stays separate from `listen()` (Fastify Testing guide); route tests use `buildApp({ overrides })`
  and `app.inject()`.

### Drizzle (infrastructure ring)

- Only repositories (`repository.ts`, `repository/`, `*.repo.ts`), `src/db`, `platform/jobs.ts` and
  composition import `src/db` or `drizzle-orm`. `lint:arch` rule `onion-db-only-in-repositories`.
- A repository `implements` its port and returns domain/contract types. Map rows inside it; never export
  `typeof t.x.$inferSelect` or `db/rows.ts` types from a repository's public methods.
- Every query stays workspace-scoped, as today (`workspaceId` in every `where`).
- **Transactions belong to the application ring**: the use case knows which operations must be atomic
  (Allegro, "Onion Architecture"). Expose it through the port (`repo.transaction(fn)` that hands the callback
  a repository bound to `tx`); implement it with `db.transaction(async (tx) => ...)`. Repositories take
  `DbOrTx` so the same methods work inside and outside a transaction. A route never opens a transaction.
  Template in [examples.md](examples.md).
- Upserts and multi-step writes (delete + re-insert of `pr_files`) are single repository methods inside a
  transaction, not loops in a handler.

### Zod (boundary)

- **Parse, don't validate** (Alexis King): data from outside (HTTP, GitHub, LLM output, job payloads read back
  from the DB) is parsed into a typed value once at the boundary. Inner rings trust the type and do not
  re-check it.
- API contracts: `export const X = z.object(...)` + `export type X = z.infer<typeof X>` in
  `vendor/shared/contracts/`. Update both copies (server and client), per the root CLAUDE.md.
- No hand-written DTO interfaces that duplicate a contract (`ReviewDto` in `reviews/helpers.ts` is a deviation).
- This repo is on Zod 3 with `fastify-type-provider-zod` 4.x. Do not use `zod/v4` imports or
  `@fastify/type-provider-zod` examples; they need Zod 4.

### Ports and adapters

- A use case reaches the outside world (LLM, GitHub, git, ripgrep, ast-grep, embeddings, tokenizer, clock if
  it matters) only through an interface. It may `import type` a port that lives next to its adapter
  (`Tokenizer`, `DepGraph`), never a concrete class or function (`lint:arch` rule
  `onion-application-adapters-type-only`).
- An adapter `implements` the port, translates errors to `ExternalServiceError`, and gets a fake in
  `adapters/mocks.ts`.
- Adapters do not import feature modules. If an adapter needs a constant, the constant moves into the adapter
  or is passed in.

### Composition root

- Wiring happens in one place per module: `module.ts` exports `makeXModule(container)`, which builds the
  repository, picks adapters from the container and passes them to the service (Seemann: compose "as close as
  possible to the application's entry point"). No DI library.
- Services take a **narrow deps object** (`{ repo, jobs, git }`), never the whole `Container`. Tests then pass
  fakes directly instead of casting and patching private fields.
- `platform/container.ts` holds infrastructure only (config, db, adapters, jobs, bus). It must not import modules;
  new module wiring never goes there.
- Lazy async factories stay as they are (`container.github()`, `container.llm(id)`): pass the factory into the
  deps object when the adapter depends on secrets resolved at call time.

### Errors

- Domain and application code throw the existing `NotFoundError`, `ValidationError`, `ExternalServiceError`,
  `ConfigError`, or `AppError` with a specific `code`. Do not create new error classes, and do not add a new
  `statusCode` argument from a domain or application file; the target design maps `code` → status in the error
  handler (see "Known deviations").
- Never return raw `error.message` from infrastructure errors to the client in new code.

### Tests per ring

| Ring | Test | How |
|---|---|---|
| Domain | `domain.test.ts` or `test/<m>-domain.test.ts` | Plain inputs, no mocks. |
| Application | `test/<m>-service.test.ts` | Hand-written fakes that `implements` the port (in-memory arrays). No `as unknown as Container`, no patching private fields. |
| Repository | `test/<m>-repository.it.test.ts` | Testcontainers (`test/helpers/pg.ts`), real Postgres. |
| HTTP | `test/<m>-routes.test.ts` | `buildApp({ config, overrides })` + `app.inject()`; DB-backed variants are `*.it.test.ts`. |

Non-`*.it.test.ts` tests stay hermetic (server/CLAUDE.md).

## Enforcement

`pnpm lint:arch` (in `server/`) runs dependency-cruiser with [server/.dependency-cruiser.cjs](../../../server/.dependency-cruiser.cjs).
CI runs the same check in `server-unit.yml`. Rules: `onion-domain-pure`, `onion-application-no-infra`,
`onion-application-adapters-type-only`, `onion-routes-no-persistence`, `onion-db-only-in-repositories`,
`onion-adapters-not-modules`, `onion-platform-not-modules`, `onion-db-not-upward`, `onion-cross-module-via-index`
(warning), `no-circular`.

Existing violations are listed in `server/.dependency-cruiser-known-violations.json` and ignored. Only new ones fail.

- When the check fails on your change, fix the import. Do not add your violation to the baseline.
- When you fix an old violation, regenerate the baseline (command in the config header) and commit it with the fix.
- The rules match file names. A use case in a file called `run-executor.ts` escapes the application rules,
  so name files by role (`service.ts`, `application/<use-case>.ts`).

## Known deviations (existing code)

These exist today and are baselined. Follow the rules above for new and changed code; refactor old code only
when the task asks for it. Before moving code, check `git log -S` for an earlier implementation (root INSIGHTS.md).

- SQL and business logic in route handlers: `pulls/routes.ts` (sync, upsert, score and cost aggregation),
  `polling/routes.ts`, `workspace/routes.ts`, `settings/routes.ts`; also `settings/feature-models.ts`.
- Drizzle row types in services and orchestrators: `reviews/service.ts` (`AgentRow`), `reviews/run-executor.ts`,
  `reviews/diff-loader.ts`, `repos/helpers.ts` (`toRepoDto(row)`).
- Services take the whole `Container` and build their own repositories (`repos`, `agents`, `reviews`, `repo-intel`
  services); `repo-intel/routes.ts` builds a second `RepoIntelService` next to `container.repoIntel`.
- `platform/container.ts` imports `AgentsRepository`, `ReviewRepository` and `RepoIntelService`, which creates
  cycles with `repo-intel`.
- `agents/helpers.ts` ↔ `agents/repository.ts` import each other.
- Adapters import a module: `adapters/astgrep` and `adapters/depgraph` → `repo-intel/constants`;
  `adapters/auth/local.ts` → `db/schema`, `db/seed`.
- The repo-intel service and pipeline import concrete adapter functions (`parseSymbols`, `extractEndpoints`).
- Errors carry HTTP status codes (`AppError.statusCode`), and the error handler's fallback returns raw `e.message`.
- No route has a `response` schema; `reviews/routes.ts` parses its body by hand; `workspace/routes.ts` does not use
  the Zod type provider; `ReviewDto` is hand-written.
- `@fastify/autoload` is installed but unused (the static registry in `modules/index.ts` is deliberate).

## Changing existing code (incremental path)

Most tasks add to a module that does not follow the rings yet. No `module.ts` exists in `server/src` today.

- **New module**: full target shape (examples.md).
- **New method on an old service**: add it to the existing class and use its existing repository. Do not
  add new infrastructure use on top of a baselined edge: no new `container.db`, no new Drizzle import, no new
  `container.<adapter>` where a repository or existing dep already covers it. Creating `module.ts` and switching to
  narrow deps is a refactor; do it only when the task asks, or when the module is small enough to finish in the same change.
- **Baselined edges hide new usage.** The baseline ignores a whole file → file edge. If `agents/service.ts` already
  imports `platform/container.ts`, `lint:arch` stays silent about any new `container.*` use in that file. Check
  the rules by hand in files that appear in the baseline.
- **`import type` counts.** The config sets `tsPreCompilationDeps: true`, so `import type { AgentRow } from '../../db/rows.js'`
  in a service is a violation. The only allowed type-only exception is a port next to its adapter.
- **`db/rows.ts`** says it exists so services in other modules can use row shapes. That is a known deviation, not
  a pattern: new code does not import it outside repositories.
- **Changing a repository method that returns rows** while other modules consume those rows: keep the old method,
  map rows to the contract type in the caller you are writing (`toAgentDto`), and move the mapping into the
  repository in a separate refactor that updates every consumer.
- **Duplicated queries**: before writing a query, search the repositories for it. A copy drifts (the PR upsert
  in `pulls` and `polling` already differs).

## Review checklist

When reviewing or finishing a change in `server/src`, check:

- [ ] `pnpm lint:arch` passes, and the baseline file did not grow.
- [ ] Each new file sits in the ring the placement table says; names say the role (`service`, `repository`, `domain`).
- [ ] Route handlers only resolve context, call one use case and return a DTO; every new or changed route has
      `params`/`body`/`response` schemas.
- [ ] No Drizzle, `src/db` or row types outside repositories; repositories return domain/contract types.
- [ ] The service gets narrow deps through its constructor, built in `module.ts`; no `Container` in the service.
- [ ] External systems are reached through ports; each new adapter has a fake in `adapters/mocks.ts`.
- [ ] Multi-step writes run in one transaction opened by the use case.
- [ ] New contracts are in both `vendor/shared` copies and typed with `z.infer`.
- [ ] Domain rules have plain unit tests; use cases are tested with port fakes; repositories with `*.it.test.ts`.
