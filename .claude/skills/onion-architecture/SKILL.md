---
name: onion-architecture
description: Onion Architecture rules for the DevDigest backend (server/src, Fastify + Drizzle + Zod) — decides which ring every piece of code lives in (domain, application, infrastructure, http, kernel, composition root), what it may import, and checks it with dependency-cruiser. Use it for ANY change under server/src/modules, server/src/kernel, server/src/composition.ts, server/src/platform or server/src/adapters — a new endpoint, query, use case, service, repository, read model, job handler, adapter or port; moving, splitting or "cleaning up" backend files; migrating a module to rings; or reviewing a backend PR/diff for layering, coupling or "where should this go". Use it even for a one-line backend query or a "quick" route. Not for client/, reviewer-core/, e2e/, pure SQL migration files, or Postgres table design.
metadata:
  version: "1.0.0"
  updated: "2026-11-29"
  sources: "references.md (same folder); docs/adr/0001-onion-architecture-for-server.md; evals/RESULTS.md"
---

# Onion Architecture for `server/`

The backend is being moved from flat modules (`routes.ts → service.ts → repository.ts`) to rings.
This skill tells you **where code goes** and **what it may import**. Library syntax lives in
`fastify-best-practices`, `drizzle-orm-patterns`, `zod`; this skill decides placement.

Why it matters here: the DB schema already holds tables for milestones M2–M8, so most future work is
"one more query / one more route" inside an existing module. Without rings, those land as Drizzle calls
in `routes.ts` and services that take the whole `Container` — untestable without Postgres and Fastify,
and every agent copies the nearest bad example. The rings keep business rules testable in memory
and let infrastructure change without touching them.

Fixed decisions (do not re-open): one folder per ring · `domain/` has its own types (no
`@devdigest/shared`, no `zod`) · errors carry only a `code`; HTTP status is mapped in
`src/http/error-status.ts` · `src/kernel/` + `src/composition.ts` as below · full migration plan in
`server/specs/onion-migration.md`. Why these decisions (alternatives, trade-offs): `docs/adr/0001-onion-architecture-for-server.md`.

## The rings

```
server/src/
  kernel/          innermost shared ring: errors.ts (ErrorCode, AppError…), ids.ts (branded ids), ports.ts (UnitOfWork, Clock, JobQueue…)
  modules/<name>/
    domain/          entities, value objects, pure rules — no I/O, no framework
    application/     use cases + ports.ts (interfaces the use cases need)
    infrastructure/  Drizzle repositories + row↔domain mappers, module-specific adapters, read models
    http/            Fastify routes, zod params/body/response schemas, toDto mappers
    index.ts         createXModule(deps) → { routes, facade?, registerJobs? } — the module's composition root
  composition.ts   app composition root: builds every module, wires cross-module facades, app.modules
  platform/        runtime (config, Container of adapters, JobRunner, runBus) — never imports modules/
  adapters/        outside world (github, git, llm…), ports in @devdigest/shared/adapters.ts
  http/error-status.ts   Record<ErrorCode, number> used by setErrorHandler in app.ts
```

An empty ring is not created (no rules → no `domain/`), but every module has `application/`, `http/`
and `index.ts`.

## The dependency rule

Dependencies point inward. A ring may import rings inside it, never outside.

| Ring | May import | Never imports |
|---|---|---|
| `kernel/` | nothing outside `kernel/` | anything else |
| `domain/` | own `domain/`, `kernel/` | `@devdigest/shared`, `zod`, `drizzle-orm`, `fastify`, `db/`, `platform/`, `adapters/`, SDKs, `node:*`, `process.env` |
| `application/` | own `domain/`, own `ports.ts`, `kernel/`, `import type` of adapter ports from `@devdigest/shared` | `drizzle-orm`, `db/` (incl. `db/rows.ts`), `fastify`, `platform/` (incl. `Container`), `adapters/`, own `infrastructure/`/`http/` |
| `infrastructure/` | own `application/` ports, own `domain/`, `kernel/`, `drizzle-orm`, `db/schema`, `db/client`, `adapters/`, SDKs | own `http/`, `fastify` |
| `http/` | own `application/`, own `domain/` types, `kernel/`, `zod`, `@devdigest/shared` contracts, `modules/_shared/` | `drizzle-orm`, `db/`, own `infrastructure/`, `platform/container` |
| `index.ts`, `composition.ts` | everything (they wire) | — |
| another module | only its `index.ts`, and only from `index.ts`/`composition.ts` | its internal files |

Read side exception: an `infrastructure/` read model may query any table in `db/schema` (e.g. the
PR list rolls up `reviews`/`agent_runs`/`findings`). Domain and application never touch tables.

Why so strict about `domain/` and shared contracts: the contracts are shaped for the UI and exist in two
drifting copies; if rules depend on them, a UI rename breaks business logic.

## Which ring? (ask in order)

1. Touches `req`/`reply`, a route schema, SSE or a status code → `http/`.
2. Does I/O — SQL, GitHub, LLM, git, fs, env, clock, randomness → `infrastructure/` (or `src/adapters/`
   if several modules need it). Its **interface** goes in `application/ports.ts` (or `kernel/ports.ts` if generic).
3. Pure calculation or state transition on in-memory data (`deriveReviewStatus`, `rollupRunCosts`) → `domain/`.
4. Orchestration — load via ports, apply rules, save, enqueue, choose the transaction boundary → one use case in `application/`.
5. Shape conversion: row → domain in `infrastructure/*.mapper.ts`; domain → DTO in `http/*.dto.ts`; body → command in the handler.
6. Constructs objects or registers job handlers → module `index.ts`.
7. Still unclear → it is two things; split it.

## Workflow

1. **Read** `server/insights.md` and the module's current files. Check whether `src/kernel/` and
   `src/composition.ts` exist yet (see *Transition period*).
2. **Plan the paths** for every new/changed file with the questions above before writing code.
3. **Port first**: interface in `application/ports.ts` — every repository method takes `workspaceId`
   first, returns domain types (never `$inferSelect` rows). Then the use case, then the Drizzle
   implementation + mapper. Multi-write use cases go through `UnitOfWork`. → `references/drizzle.md`
4. **Use case** = one class/function per action, constructor takes a small object of named ports.
   Never pass `Container`: hidden dependencies are what made today's services untestable. → `references/di-and-testing.md`
5. **Handler** = schema-parsed input → command → exactly one `useCase.execute` → `toDto` → return.
   Every route declares `params`/`body` **and** `response` schemas. → `references/fastify.md`, `references/zod.md`
6. **Errors**: throw kernel `AppError` subclasses with an `ErrorCode`; a new code gets a status in
   `src/http/error-status.ts`. Business code never mentions HTTP statuses.
7. **Wire** in the module `index.ts`; register job handlers in `registerJobs`, not inside route registration.
8. **Test at the owning ring**: domain → plain unit; application → in-memory fakes of the ports (no
   Postgres, no `buildApp`); infrastructure → `*.it.test.ts`; http → `buildApp({ overrides })` + `inject`.
9. **Check**: `node .claude/skills/onion-architecture/scripts/check-layers.mjs` (from the repo root or a
   worktree). It reports violations in the files you changed. New error-level violations must be fixed;
   pre-existing ones are listed so you don't add more. Besides import rules it scans added lines of
   legacy flat files for new `db.*` / `container.db` / `new XService(container)` calls; passing
   container members into a `createXModule({...})` factory is allowed. Also run `pnpm typecheck` and the relevant tests.

## Transition period (migration in progress)

Modules are migrated in the order of `server/specs/onion-migration.md`; until then some are flat.

- **Touching a flat module for a feature/fix**: don't rewrite the module. Put the *new* code in rings
  inside that module (`modules/pulls/application/…`, `…/infrastructure/…`, `…/domain/…`) and call it
  from the legacy `routes.ts` with one line. Never add new Drizzle calls or new `Container`-taking
  services to legacy files — the checker flags new `drizzle-orm`/`db` imports in a legacy `routes.ts`.
- **`src/kernel/` missing**: create only what you need. Kernel imports nothing, so *move* the error
  classes into `kernel/errors.ts` and leave `platform/errors.ts` as a one-line re-export of kernel
  (never the other way round — the checker rejects kernel → platform). Keep any existing HTTP
  status argument for now if removing it would touch unrelated call sites; the spec removes it later.
- **`src/composition.ts` missing**: build the module's ring objects in a `modules/<m>/index.ts` factory
  and call it from the legacy plugin; do not invent the app-wide composition root inside a feature task.
- Migrating a whole module is its own move-only task → `references/migration.md`.

## Reviewing a diff for layering

Run the checker against the PR base (`check-layers.mjs --base main`), then read the diff for what the
tool can't see: business rules in handlers, a handler calling several use cases, missing `response`
schema, repository returning rows, `workspaceId` missing from a port, status codes in use cases.
Report each finding with `file:line`, the rule broken, and the target ring/file for the fix — also
for something *missing* (no test, no response schema): cite the file/line where it belongs. The fix
for misplaced code is to **move** it, not delete it: a query in a handler becomes a method on a
repository port in `application/ports.ts` with its Drizzle implementation in `infrastructure/`; a
status code in a use case becomes an `ErrorCode` mapped in `src/http/error-status.ts`.

## Pre-finish checklist

- [ ] Each new/changed file is in a ring folder, `index.ts`, `kernel/` or `composition.ts`.
- [ ] No `drizzle-orm` / `src/db/**` / `$inferSelect` outside `infrastructure/`, `db/`, `platform/`, roots.
- [ ] `domain/` imports only `domain/` and `kernel/`; no I/O.
- [ ] No use case receives `Container`; constructors take named ports.
- [ ] Repository ports take `workspaceId` and return domain types or explicit read-model types.
- [ ] Handlers call one use case; routes have a `response` schema; `toDto` lives in `http/`.
- [ ] Errors carry an `ErrorCode` only; new codes are in `src/http/error-status.ts`.
- [ ] Job handlers registered from `index.ts`/`registerJobs`.
- [ ] Tests added at the owning ring.
- [ ] `check-layers.mjs` reports no new error-level violations; `pnpm typecheck` passes.

## References (open only what the task needs)

- `references/layers.md` — ring rules in depth, kernel, composition roots, cross-module access.
- `references/fastify.md` · `references/drizzle.md` · `references/zod.md` · `references/di-and-testing.md`
- `references/migration.md` — moving a flat module into rings (move-only PRs, baseline).
- `examples.md` — bad → good on real code (`pulls/routes.ts`, `repos/service.ts`, …).
- `templates/module/` — skeleton for a new module (`*.ts.tpl`).
- `assets/dependency-cruiser.cjs` — the canonical layer rules (copy to `server/.dependency-cruiser.cjs`).
- `references.md` — sources (Palermo, Clean Architecture, Fastify, Drizzle, dependency-cruiser).
- Maintaining this skill (not needed for normal use): `evals/` — regression cases (`claude plugin eval`), `evals/RESULTS.md` — last benchmark,
  `evals/trigger-evals.json` — trigger set for description tuning, `scripts/grade_static.py` — grading facts for a run.
