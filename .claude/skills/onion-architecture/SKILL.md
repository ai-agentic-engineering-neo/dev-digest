---
name: onion-architecture
description: "Onion Architecture rules for the DevDigest backend (server/ and reviewer-core/): which ring a file belongs to, what it may import, where Fastify, Drizzle, Zod, adapters and the DI container fit, and the dependency-cruiser check that enforces it. Use this skill whenever you add or change backend code: a new module, route, service, repository, adapter, port or reviewer-core function; moving a query; deciding 'where does this code go'; reviewing a backend diff for layering; or fixing an arch:check / dependency-cruiser violation. Use it even when the user does not say 'architecture' but the change touches server/src/modules, server/src/adapters, server/src/db or reviewer-core/src."
metadata:
  version: 1.0.0
  tags: architecture, onion, clean-architecture, ports-and-adapters, fastify, drizzle, zod, dependency-cruiser, backend
---

# Onion Architecture for the DevDigest backend

The point is one rule: **source code dependencies point inward only**. The review engine and the
contracts at the centre must keep working when Fastify, Drizzle, Postgres, GitHub or an LLM SDK change.
Infrastructure is replaceable; the domain is not. Palermo's four tenets, which everything below applies:

1. The application is built around an independent object model.
2. Inner layers define interfaces. Outer layers implement interfaces.
3. Direction of coupling is toward the center.
4. All application core code can be compiled and run separate from infrastructure.

An outer ring may call **any** inner ring directly (not only the next one), so a route may call a
pure helper without a pass-through service.

## The rings in this repo

We map rings onto the existing folders. Do not rename or restructure them.

| Ring (inner → outer) | What lives there | Paths |
|---|---|---|
| **1 · Domain core** | Contracts (Zod schemas, DTO types, **port interfaces**); the pure review engine; pure module logic | `server/src/vendor/shared/**`, `reviewer-core/src/**`, pure files like `modules/pulls/findings-summary.ts`, `modules/*/constants.ts` |
| **2 · Application** | Use cases: orchestrate domain + ports, own transactions | `modules/<name>/service.ts`, `run-executor.ts`, `diff-loader.ts`, `helpers.ts` (DTO mappers) |
| **3 · Infrastructure** | Drizzle and Postgres, SDK clients, git, filesystem | `modules/<name>/repository.ts`, `modules/<name>/repository/`, `src/db/**`, `src/adapters/**` |
| **4 · Delivery and composition** | HTTP (Fastify), the plugin registry, request context, the DI container, boot | `modules/<name>/routes.ts`, `modules/index.ts`, `modules/_shared/`, `app.ts`, `server.ts`, `platform/container.ts` |

`platform/` is mixed: `container.ts` is the composition root (it may import everything); `errors.ts`
and `config.ts` are inner-ring utilities anyone may import; `jobs.ts`, `sse.ts` and `run-logger.ts` are infrastructure.
`modules/repo-intel/**` is starter infrastructure marked "do not touch" in `server/AGENTS.md`. Consume it
through `container.repoIntel` and leave it out of the rules.

## Who may import what

| From ↓ / may import → | drizzle-orm, `db/schema` | `db/rows.ts` (row types) | fastify | `adapters/*` (concrete) | own `repository` | other module's `repository` | `@devdigest/shared` |
|---|---|---|---|---|---|---|---|
| `routes.ts` | ✗ | ✓ | ✓ | ✗ | ✓ (CRUD lane) | ✗ | ✓ |
| service and other application files | ✗ | ✓ | ✗ | ✗ | ✓ | ✗ (use `container.xRepo`) | ✓ |
| `repository.ts` | ✓ | ✓ | ✗ | ✗ | — | ✗ | ✓ |
| `adapters/*` | ✓ (infra to infra) | ✓ | ✗ | ✓ | ✗ | ✗ | ✓ |
| `vendor/shared`, `reviewer-core` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (and only `zod`) |

Details and the reasons behind each cell are in `rules/layers.md`.

## Two lanes: choose per endpoint

Onion is not free. Every source warns against wrapping CRUD in ceremony ("If your domain layer would
be empty, you don't have a domain to protect"). So:

- **CRUD lane:** read or write rows and return DTOs, with no rules. Use `routes.ts → repository → helpers mapper`. No service.
- **Logic lane:** anything with rules, orchestration, several repositories or ports, external calls or
  transactions. Use `routes.ts → service.ts → repository / ports / domain functions`.

Move an endpoint from the CRUD lane to the logic lane once it gains its first rule. Drizzle stays out of `routes.ts` in **both** lanes.

## Where does this code go?

Answer these questions in order and stop at the first "yes":

1. Is it a type, a Zod schema or an interface another package must share? It goes in `vendor/shared` (**and** `client/src/vendor/shared`
   when it is a contract the web app sees).
2. Is it a pure function of its inputs (no I/O, no clock, no env)? It goes in the domain ring: `reviewer-core` for engine
   behaviour, otherwise a pure file in the module.
3. Does it talk to Postgres? It goes in `modules/<name>/repository.ts`.
4. Does it talk to another external system (GitHub, git, LLM, filesystem, a CLI)? Make it an adapter behind a port: see `rules/ports-adapters.md`.
5. Does it parse HTTP input, choose a status code or know about `req` and `reply`? It goes in `routes.ts`.
6. Does it coordinate the above for one use case? It goes in `service.ts`.

## Workflow

1. **Before writing:** place every new file and function with the questions above. If something does not fit
   cleanly, that is a design signal, so do not paper over it with an import.
2. **While writing:** follow the rule file for the ring you are in:
   - `rules/fastify-routes.md`: thin routes, Zod at the edge, the error mapping.
   - `rules/drizzle-repositories.md`: queries, row types, the pg-error translation, transactions.
   - `rules/ports-adapters.md`: adding or changing an external integration.
   - `rules/domain-core.md`: reviewer-core and pure logic, with data in and data out.
   - `rules/zod-boundaries.md`: parse, don't validate.
3. **After writing:** run the architecture check (`rules/enforcement.md`):
   ```sh
   cd server && npx depcruise src --ignore-known --output-type err-long
   ```
   A violation's `comment` tells you the fix. Fix the code. **Never** regenerate the baseline to make a new
   violation go away; the baseline only shrinks.
4. Before or after examples taken from this codebase are in `examples.md`.

## Tests follow the rings

| Ring | Test style |
|---|---|
| Domain (reviewer-core, pure helpers) | Plain unit tests with no mocks and no Docker. If you need a mock here, I/O has leaked inward. |
| Application (service) | Unit tests with fake ports through `ContainerOverrides` / `adapters/mocks.ts` (`MockLLMProvider`, …). |
| Infrastructure (repository) | `*.it.test.ts` against testcontainers Postgres. |
| Delivery (routes) | `app.inject()` it-tests through `buildApp`. |

## Red flags (stop and re-place the code)

- `import … from 'drizzle-orm'` or `../../db/schema.js` in a `routes.ts`, `service.ts` or `helpers.ts`.
- `typeof schema.x.$inferSelect` outside a repository. Add the row type to `db/rows.ts` instead.
- `container.db.select/insert/update…` anywhere except a repository. A service may only *pass*
  `container.db` to its own repository's constructor.
- `FastifyRequest`, `FastifyReply` or `app` passed into a service or domain function.
- An adapter importing from `modules/`, or reviewer-core importing a server path or an SDK.
- `process.env` in a module or in reviewer-core. Env is read by `platform/config.ts`, the infrastructure
  (`adapters/`, `db/` scripts) and nothing else, and secrets come only from `container.secrets`.
- `reply.code(404)` decided in a service. Throw `NotFoundError` and let the global handler map it.
- A Zod `.parse()` deep inside a service on data that a route or adapter already parsed.

## What we deliberately do not do

These are YAGNI for an app this size, and several sources call them overkill: CQRS or command buses, domain-event buses
or outbox, Result/Either libraries, a value object per primitive, separate persistence models with mappers
for every table, a DI framework (Inversify, Awilix), or an interface per repository. Add one only when a
concrete need appears: a second implementation, a unit test that needs a fake, or a multi-aggregate transaction.

## References

The articles behind each rule, with the takeaway we used from each, are in `references.md`.
