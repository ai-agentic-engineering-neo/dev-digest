# Rings, layout and the contested choices

## The rings in detail

| Ring | Holds | May import | Must not import |
|---|---|---|---|
| **Domain** | Types, `as const` enums, value objects, branded types, pure rule functions, domain errors | Other domain files of the same module, `modules/_shared/domain*`, `platform/errors.ts`, pure platform helpers, `import type` from `@devdigest/shared`, `@devdigest/reviewer-core` | Application, outer ring, `src/db`, `src/adapters`, platform I/O, Fastify, Drizzle, SDKs, runtime Zod schemas |
| **Ports** (part of application) | Interfaces the use cases need: repositories, `UnitOfWork`, `RunEvents`, `JobScheduler`, `Clock`; plus the shared ports in `@devdigest/shared/adapters.ts` | Domain, contract types | Implementations |
| **Application** | Use cases (`service.ts`): orchestration, transaction boundary, authorization-by-workspace checks that need loaded data | Domain, ports, kernel, `@devdigest/reviewer-core` | Repositories (classes), `src/db/**`, `src/adapters/**`, `platform/container.ts` and platform I/O, Fastify, Drizzle, SDKs |
| **Outer: driving** | Fastify routes and plugins (`http/`, `routes.ts`), `modules/_shared/context.ts` | Everything inward | Repositories, `src/db`, Drizzle |
| **Outer: driven** | Repositories (`infrastructure/`, `repository.ts`), `src/db/**`, `src/adapters/**`, `platform/{jobs,sse,config,prompts,contained-read}.ts` | Everything inward, their tool | Routes, feature modules (adapters) |
| **Composition root** | `platform/container.ts`, each module's plugin function, `app.ts`, `server.ts` | Everything | — |

Palermo's four tenets (Part 4, 2013), which these rules implement:
1. The application is built around an independent object model.
2. Inner layers define interfaces. Outer layers implement interfaces.
3. Direction of coupling is toward the center.
4. All application core code can be compiled and run separate from infrastructure.

Tenet 4 is the practical test: **every domain and application file must be importable in a
Vitest unit test with no Postgres, no network and no `Container`.**

## Folder layout (big modules)

```
modules/reviews/
  domain/
    finding.ts            FindingStatus, canTransition(), Finding value helpers
    score.ts              pure scoring rules (or reuse reviewer-core's scoreFromFindings)
    errors.ts             FindingNotFound extends NotFoundError, InvalidFindingAction extends AppError
  application/
    ports.ts              ReviewsRepository, FindingsRepository, UnitOfWork, RunEvents, Clock
    reviews.service.ts    runReview(), actOnFinding(), cancelRun()
    run-executor.ts       the long-running use case (still application: ports only)
  infrastructure/
    reviews.repository.ts implements ReviewsRepository with Drizzle
    unit-of-work.ts       implements UnitOfWork with db.transaction
    mappers.ts            row ↔ domain
  http/
    routes.ts             Fastify plugin: composes the service, declares routes
    dto.ts                domain → API DTO (only where they differ)
  index.ts                facade for other modules (types + a narrow API)
```

## Flat layout (small modules)

```
modules/settings/
  domain.ts       rules (e.g. which feature-model keys are valid)
  ports.ts        SettingsRepository
  service.ts      use cases
  repository.ts   Drizzle implementation
  routes.ts       Fastify plugin + composition
  constants.ts
  index.ts        only if another module needs something
```

`.dependency-cruiser.cjs` recognises exactly these names. `helpers.ts`, `status.ts`,
`diff-loader.ts` etc. are "unclassified": they are only checked for Drizzle/db use and module
walls. New code should use ring names.

## Decisions on contested points (and why)

| Question | Sources disagree | Our choice | Why |
|---|---|---|---|
| Where do repository interfaces live? | Palermo: in the first ring around the domain. Graça and Three Dots: application layer | **Application** (`ports.ts`) | Our domain is pure rules. Persistence needs are use-case-shaped, and one place per module is easier to find |
| May an outer ring skip a ring? | Strict layering vs "any outer may call any inner" (Graça, Drotbohm, Allegro) | **Skipping allowed inward** (route → domain type is fine) | Strict pass-through methods are boilerplate with no protection gain |
| Repository for everything? | Cosmic Python, Classmethod, domain-driven-hexagon: not for thin CRUD | **Repository for all DB access, but read models allowed** | Keeps the "no Drizzle outside infrastructure" rule simple to enforce, while pure reads skip domain objects |
| Transaction: pass `tx` from the controller (Sentry), repository owns it (Classmethod), or Unit of Work (Cosmic Python)? | All three exist | **UoW port owned by the use case** | Keeps Drizzle's `tx` type out of ports. The use case knows the consistency boundary; the controller doesn't |
| Errors with HTTP status in the core? | NDepend: own exception types; Clean: no outer vocabulary inside | **Domain errors subclass the `platform/errors.ts` taxonomy**; no ad-hoc status numbers in the core | The taxonomy already exists and is mapped by `app.ts`. Its status is a category hint used only by the error handler. Rewriting it gains little; new code names its errors |
| Rich classes vs functions? | Fowler (Anemic Domain Model) vs functional TS practice | **Pure functions + value objects**, rules in the domain | Same goal (rules in the core, not in services) in idiomatic TypeScript |
| One onion or many? | Drotbohm: one onion per module ("sliced onion") | **One onion per module**, walls between modules | Matches the Fastify plugin-per-module design; modules talk through facades |
| DI container library (awilix, inversify)? | Several templates use one; Palermo: "works just fine without" | **No library**: the existing hand-written `Container` | Explicit, typed, already supports test overrides |
