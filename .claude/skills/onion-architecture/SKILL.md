---
name: onion-architecture
description: "Onion (ports & adapters) architecture rules for the DevDigest backend: server/ (Fastify 5 + Drizzle/Postgres + Zod + LLM/GitHub/git adapters) and reviewer-core/ (the pure review engine). Says which layer a piece of code belongs to and which way imports may point: domain helpers/constants → ports (@devdigest/shared interfaces) → application services (service.ts use cases, transaction boundaries, AppError) → infrastructure (routes.ts, repository.ts, src/adapters/*, src/db, jobs, SSE) wired in the container composition root. Use when adding, moving, splitting or reviewing a backend module, route, service, repository, adapter, port, job handler or domain helper, when wiring a new external SDK, adding a DB transaction, or asking 'where should this go on the server?'. Enforced by dependency-cruiser (server/.dependency-cruiser.cjs). Not for Fastify API details (fastify-best-practices), Drizzle syntax (drizzle-orm-patterns), schema design (postgresql-table-design), Zod usage (zod) or the web client (frontend-ui-architecture)."
metadata:
  version: "1.1.0"
  updated: "2026-11-29"
  scope: server, reviewer-core
  tags: architecture, onion, hexagonal, ports-and-adapters, clean-architecture, fastify, drizzle, dependency-cruiser
---

# Onion Architecture (DevDigest backend)

Which ring code lives in and which way its imports point. Every rule has an ID and a severity so a review can cite it ("OA-R1, CRITICAL").

- **CRITICAL**: breaks the dependency rule. Usually caught by `depcruise`. Fix before merging.
- **HIGH**: will spread coupling. Fix in the same PR.
- **MEDIUM**: hurts consistency. Fix when you touch the file.

**The one rule:** source dependencies point **inward only**. An inner ring never names anything from an outer ring: no type, no import, no table, no SDK.

**Copy the reference module:** `server/src/modules/pulls/` (`types` → `helpers` → `ports` → `repository` → `service` → thin `routes`, wired as `container.pulls`, tested by `test/pulls-service.test.ts`). **New module:** `node .claude/skills/onion-architecture/scripts/new-module.mjs <name> --table <schemaExport>` scaffolds exactly that shape.

**Out of scope** (use these instead): Fastify APIs → `fastify-best-practices`. Drizzle syntax → `drizzle-orm-patterns`. Tables and indexes → `postgresql-table-design`. Schemas → `zod`. Web client → `frontend-ui-architecture`.

## The rings in this repo

```
 Infrastructure  routes.ts (driving) · repository.ts + src/db (driven) · src/adapters/* (driven)
                 platform/{jobs,sse} · app.ts + platform/container.ts = composition root
   Application   modules/<m>/service.ts (+ run-executor-style orchestrators): use cases,
                 transaction boundaries, AppError
     Ports       @devdigest/shared/adapters.ts (LLMProvider, GitHubClient, GitClient, CodeIndex…)
                 + modules/<m>/ports.ts when a module needs its own (store, clock…)
       Domain    @devdigest/shared contracts · modules/<m>/{helpers,constants,types}.ts
                 · reviewer-core (innermost: pure engine, one port = LLMProvider)
```

## Where does X go? (decision table)

| You are adding… | Ring | Put it in | Rule |
|---|---|---|---|
| A new module | all rings | `scripts/new-module.mjs <name> --table <export>`, then fill the TODOs | — |
| An HTTP endpoint | Infra (driving) | `modules/<m>/routes.ts` → calls the service from `container.<m>` | F1 |
| A business scenario ("refresh repo", "run review") | Application | a method on `modules/<m>/service.ts` | A1 |
| A rule, formula or derivation (status, score, cost) | Domain | pure function in `modules/<m>/helpers.ts` | D1 |
| A threshold, job kind, default | Domain | `modules/<m>/constants.ts` (UPPER_SNAKE + JSDoc) | D1 |
| A SQL query / upsert / pgvector search | Infra (driven) | `modules/<m>/repository.ts` (or `repository/*.repo.ts`) | R1–R4 |
| Several writes that must succeed together | Application owns, infra executes | `this.deps.uow.run(async (tx) => …)` in the service; repo methods take `tx?: TxHandle` and call `executor(this.db, tx)` | A3, R3 |
| A fake store for a service unit test | Port | `modules/<m>/ports.ts` interface, repository `implements` it | P3, T1 |
| A new external system or SDK | Port + adapter | interface in `@devdigest/shared/adapters.ts`, impl in `src/adapters/<x>/`, fake in `src/adapters/mocks.ts`, slot in `ContainerOverrides` | P1–P3 |
| A background job | Infra (driving) | handler registered by the service, body = a use-case call | F5 |
| An API payload type | Domain contract | `@devdigest/shared` (both vendored copies) | D2 |
| Something two modules need | Shared kernel | `modules/_shared`, `@devdigest/shared`, or a container facade | B1 |
| Wiring (which impl backs which port) | Composition root | a `get <m>()` getter in `platform/container.ts` (at the `onion:*` markers) | C1 |

## Rules

### Dependency rule (L)
- **OA-L1 · CRITICAL.** Imports point inward: `routes / repository / adapters → service → ports → domain`. An outer ring may import any inner ring. The reverse is never allowed.
- **OA-L2 · CRITICAL.** Domain files (`helpers.ts`, `constants.ts`, `types.ts`, `domain/*`) import nothing from `fastify`, `drizzle-orm`, `postgres`, SDKs, `src/db`, `src/adapters`, `platform/container`, or the module's `routes`/`service`/`repository`. _(depcruise `oa-domain-pure`)_
- **OA-L3 · CRITICAL.** `reviewer-core` never imports `server/` (only `@devdigest/shared`). Its only side effect is the injected `LLMProvider`. _(`oa-core-no-server`)_

### Domain (D)
- **OA-D1 · HIGH.** Domain logic is pure functions or value objects: same input, same output, no I/O. `Date.now()`, `randomUUID()` and config arrive as parameters, the way `deriveReviewStatus({ …, now })` does.
- **OA-D2 · CRITICAL.** Contracts come from `@devdigest/shared`, which depends on nothing but `zod` (`oa-shared-pure`). Drizzle row types (`$inferSelect`, `db/rows.ts`, `*Row`) never leave the infrastructure ring. Repositories map rows to DTOs or domain types.

### Application (A)
- **OA-A1 · HIGH.** One public service method is one use case. It loads through ports or repositories, calls domain functions, persists, and returns a DTO. It holds no SQL, no HTTP and no SDK calls.
- **OA-A2 · HIGH.** New services take their collaborators (store port, other ports, `uow`, `log`) as a `deps` object in the constructor, built in the composition root (`container.<m>`), never in `routes.ts`. Don't add `container.x` lookups inside methods. Existing `new XService(container)` code is legacy: migrate it when you touch it.
- **OA-A3 · HIGH.** The use case owns the transaction boundary via the `UnitOfWork` port (`container.uow`, `platform/unit-of-work.ts`). Routes never open one, a repository method never opens one for a multi-step workflow, and no network call runs inside one. See [references/drizzle.md](references/drizzle.md).
- **OA-A4 · MEDIUM.** Services throw `AppError` subclasses (`NotFoundError`, `ValidationError`, `ExternalServiceError`, `ConfigError`). They don't set HTTP status codes or reply objects.

### Ports & adapters (P)
- **OA-P1 · CRITICAL.** Every external system (LLM, embeddings, GitHub, git, FS search, ast-grep, tokenizer, dep graph, secrets) sits behind a port, and its SDK is imported only in `src/adapters/<x>/`. Pure in-process libraries (`zod`, `graphology`, `p-queue`) are not external systems. _(`oa-sdk-only-in-adapters`)_
- **OA-P2 · HIGH.** The port is shaped by what the core needs, not by the SDK. An adapter returns domain or shared types, validates foreign payloads with Zod, and maps SDK failures to `ExternalServiceError`/`ConfigError`. Adapters never import routes, services or repositories. _(`oa-adapters-no-app`)_
- **OA-P3 · HIGH.** A new port ships with a fake in `src/adapters/mocks.ts` and an override slot in `ContainerOverrides`, so tests stay hermetic.

### Fastify, the driving adapter (F)
- **OA-F1 · CRITICAL.** `routes.ts` is transport only: Zod `params`/`body` from `@devdigest/shared` via the type provider, `getContext()`, one service call, status code. No `drizzle-orm`, no `db/schema`, no repository import, no business `if`. _(`oa-orm-only-in-persistence`, `oa-routes-thin`)_
- **OA-F2 · HIGH.** One module is one encapsulated plugin registered in `modules/index.ts`. App-wide infrastructure (`container`, error handler, helmet, CORS, rate limit) lives at the root in `app.ts`. Modules don't decorate the instance for one another.
- **OA-F3 · MEDIUM.** Hooks (`onRequest`, `preHandler`) carry only cross-cutting concerns (auth/context, rate limit, logging), never business rules.
- **OA-F4 · HIGH.** Errors reach the client only through the root `setErrorHandler` (`AppError` → `{ error: { code, message, details } }`). Routes don't build ad-hoc error bodies.
- **OA-F5 · MEDIUM.** JobRunner handlers and SSE streams are driving adapters too. They call a use case and never query tables directly.

### Drizzle, the driven adapter (R)
- **OA-R1 · CRITICAL.** `drizzle-orm`, `postgres` and `src/db/{schema,rows,client}` are imported only by repositories, `src/db/*`, DB-backed adapters (`src/adapters/*`, `platform/jobs.ts`) and the composition root. _(`oa-orm-only-in-persistence`)_
- **OA-R2 · HIGH.** A repository speaks the domain language (`findOpenPulls(repoId)`, `findSimilarChunks(embedding, k)`) and returns DTOs or domain types. The row → DTO mapper lives next to the repository, not in a domain `helpers.ts`.
- **OA-R3 · HIGH.** Repository methods that may be part of a larger write accept a `DbOrTx` executor (`db` or `tx`), so a use case can run them inside one `db.transaction`.
- **OA-R4 · MEDIUM.** Raw `sql\`\``, pgvector operators and `onConflictDoUpdate` stay inside repository methods with intention-revealing names.

### Module boundaries (B)
- **OA-B1 · HIGH.** A module never imports another module's files. Share through `modules/_shared`, `@devdigest/shared`, or a facade the container exposes (`container.agentsRepo`, `container.repoIntel`). Only the owner module writes its tables. Others may read through its facade. _(`oa-no-cross-module`)_

### Composition root (C)
- **OA-C1 · HIGH.** Only `platform/container.ts` (and `app.ts`/`server.ts`) chooses concrete classes for ports. Everything else depends on interfaces, so tests swap implementations through `ContainerOverrides`.

### Tests (T)
- **OA-T1 · HIGH.** Test each ring at its own seam. Domain: plain unit tests, no mocks. Application: fakes from `mocks.ts`, hermetic. Repositories and routes with SQL: `*.it.test.ts` on testcontainers Postgres.
- **OA-T2 · MEDIUM.** The `depcruise` architecture check is part of the suite. A new violation fails CI. Fixing a legacy one means regenerating the baseline.

## Rationalizations (and why they don't hold)

| "It's fine because…" | Reality | Do instead |
|---|---|---|
| "It's just one query, a repository is overkill" | `pulls/routes.ts` started as one query and grew to 333 lines of SQL + GitHub sync, then got copied into `polling` | One repository method now; it stays small (F1, R1) |
| "It's only a type import, not a runtime dependency" | `import type` of a row still couples the core to the table shape; depcruise counts it | Map to a domain type in the repository (D2) |
| "The service already has the container, I'll just grab `container.db`" | That's a service locator: the service can't be unit-tested with fakes any more | Inject the port in `deps` (A2, C1) |
| "Two writes, what could fail?" | `setSkills` delete + insert lost every skill on an FK error until it moved into `uow.run` | One `uow.run` per multi-write use case (A3) |
| "I'll wrap the whole use case, GitHub call included, in the transaction" | It pins one of ~10 pooled connections for the network round-trip | Network first, then a short transaction for the writes |
| "I need this constant from the other module" | Cross-module imports turn modules into one ball of mud | `modules/_shared`, `@devdigest/shared` or a container facade (B1) |
| "depcruise complains, I'll regenerate the baseline" | The ratchet fails CI when the baseline grows | Fix the import; the baseline only shrinks (T2) |
| "It's a pure lib, so wrapping it is ceremony" | Correct for `zod`, `graphology`, `p-queue` | Use it directly; make a port only if a test must fake it or we may swap it |

## Workflow

1. **Before adding a file:** find its row in the decision table and check whether a helper, port or repository method already exists. A whole new module: run `scripts/new-module.mjs`.
2. **Before adding an import:** ask which ring the file is in and which ring the import is in. If the import points outward, invert it: define a port inward and implement it outward.
   The PostToolUse hook (`.claude/hooks/onion-check.sh`) runs depcruise on every server file you edit and reports a new violation immediately: fix it, don't baseline it.
3. **Before finishing:** run the checklist below, then inside `server/`:
   ```sh
   pnpm typecheck
   pnpm exec vitest run --exclude '**/*.it.test.ts'
   pnpm exec vitest run .it.test          # if SQL/routes changed (Docker)
   pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs \
     --ignore-known .dependency-cruiser-known-violations.json --output-type err   # Node 20/22/24, not 23
   ```

## Review checklist

- [ ] No `drizzle-orm` / `db/schema` / repository import in `routes.ts` (F1, R1)
- [ ] Routes only parse, call one service method and set status (F1)
- [ ] Domain helpers import no framework, ORM, SDK, DB or adapter (L2)
- [ ] No `*Row` / `$inferSelect` type outside the infrastructure ring (D2)
- [ ] New external calls go through a port + adapter + fake (P1–P3)
- [ ] Multi-write use cases run in one `uow.run`, repos take `tx?: TxHandle` (A3, R3)
- [ ] Services get their collaborators from `deps`, wired in `container.ts` (A2, C1)
- [ ] Services throw `AppError` subclasses, never touch `reply` (A4, F4)
- [ ] No import of another module's files (B1)
- [ ] `depcruise` passes with no new violations (T2)

## References

- [references/layers.md](references/layers.md): each ring with good and bad examples from this repo
- [references/fastify.md](references/fastify.md): thin routes, plugin encapsulation, decorators, error handler, jobs/SSE
- [references/drizzle.md](references/drizzle.md): repositories, row → DTO mapping, `DbOrTx`, transactions, pgvector
- [references/ports-adapters.md](references/ports-adapters.md): adding a port + adapter + fake, step by step
- [references/testing.md](references/testing.md): which test goes with which ring
- [references/enforcement.md](references/enforcement.md): the dependency-cruiser rules, baseline and CI job
- [references/migration.md](references/migration.md): known legacy violations and the touch-it-fix-it order
- [scripts/new-module.mjs](scripts/new-module.mjs): scaffold a module in the reference shape
- Built-in DevDigest agent applying these rules to PR diffs: [docs/agent-prompts/architecture-reviewer.md](../../../docs/agent-prompts/architecture-reviewer.md) (seeded disabled)
- [README.md](README.md): motivation, decisions, all sources, changelog
