---
name: onion-architecture
description: "Onion Architecture (ports & adapters) rules for the DevDigest backend `server/`: which ring code belongs to, the one-way dependency rule, how Fastify routes, services, Drizzle repositories, Zod contracts and external SDK adapters (LLM, GitHub, git, ripgrep, ast-grep) must be layered, composition root and DI via `container`. Documentation-only (no automated check installed). Use when creating or changing a backend module, adding a repository/adapter/service/route, deciding where backend code belongs, wiring a new external dependency, or reviewing imports between layers. Applies to NEW code only; existing modules are grandfathered. Not for Fastify API details (see fastify-best-practices), Drizzle/SQL details (see drizzle-orm-patterns, postgresql-table-design) or Zod API (see zod)."
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-30"
  stack: "Node 22, TypeScript 5.9, Fastify 5, Drizzle 0.45 + Postgres, Zod 3"
---

# Onion Architecture (backend)

Answers one question: **which ring does this code belong to, and what may it import?**
Details: [rings & matrix](references/layers-and-rings.md) · [Fastify](references/fastify.md) · [Drizzle/Postgres](references/drizzle-postgres.md) · [Zod boundaries](references/zod-boundaries.md) · [external SDKs](references/external-sdks.md) · [testing](references/testing.md) · [optional automated check, not installed](references/enforcement.md) · [examples](examples.md). Sources: [README.md](README.md).

## The rule

Dependencies point **inward only**. Inner rings define interfaces; outer rings implement them (Palermo's tenets: independent object model · inner layers define interfaces, outer implement · coupling toward the center · core compiles and runs without infrastructure).

```
presentation  routes.ts · modules/index.ts · platform/container.ts · app.ts   (HTTP, SSE, wiring)
infrastructure repository.ts (Drizzle) · adapters/* (SDKs, git, rg) · db/* · platform/jobs.ts
application   service.ts · run-executor.ts                                    (use-cases, depend on PORTS)
domain        @devdigest/shared · @devdigest/reviewer-core · helpers.ts · ports.ts  (pure, no I/O)
```

Onion-lite: **no new folder tree**. Use the existing `routes.ts → service.ts → repository.ts`; add `ports.ts` only when a module needs it (see below).

## Where does it go?

| Thing | Ring / location | Rule |
|---|---|---|
| Business rule, pure calculation | `helpers.ts` (domain) or `@devdigest/reviewer-core` | No I/O, no Fastify, no Drizzle, no `process.env` |
| API contract, DTO | `@devdigest/shared` (Zod) | Mirror to client copy when UI uses it |
| Port for an external system | `@devdigest/shared` (`LLMProvider`, `GitHubClient`…) | Interface only |
| Port for a module's persistence | `modules/<m>/ports.ts` | Interface + plain types, no `db/` imports |
| Use-case / orchestration | `modules/<m>/service.ts` | Depends on ports and `container`, throws `AppError` |
| SQL / Drizzle | `modules/<m>/repository.ts` | The only place importing `drizzle-orm` and `db/schema` for that module |
| SDK / network / FS / process | `adapters/<name>/` | Implements a port; never imports `modules/**` |
| Mock of a port | `adapters/mocks.ts` | Every new port gets one |
| HTTP route | `modules/<m>/routes.ts` | Parse via route `schema`, call service, return. No SQL, no branching business logic |
| Wiring (`new X()`) | `platform/container.ts` (composition root) | The only place allowed to construct adapters/repos |

## Hard rules (NEW code)

1. `service.ts` / `run-executor.ts` never import `drizzle-orm`, `fastify`, `postgres`, `src/db/**`, `src/adapters/**`, or read `process.env`. Get adapters via `container`, secrets via `container.secrets`.
2. `routes.ts` never imports `drizzle-orm`/`src/db/**`. A new module has a `service.ts` and `repository.ts`; no "routes-only" modules.
3. `adapters/**` never import `modules/**`. Shared constants an adapter needs live in `adapters/` or `@devdigest/shared`, not in a feature module.
4. A module never imports another module's `repository.ts`. Cross-module access goes through that module's service/facade (see `repo-intel`).
5. Repositories do not leak Drizzle row types or query builders outward: map to the contract/plain type at the repository (or `helpers.ts`) boundary.
6. A new external system = port (shared) + adapter + mock + registration in `container.ts`. Never `new OpenAIProvider()` / `new XRepository()` inside a service.
7. Parse input once at the edge (route `schema` / `Schema.parse` at an adapter boundary). Inner rings receive already-typed values and do not re-validate.
8. Do not add a port "just in case": introduce one when the technology may change, tests need a fake, or there are multiple implementations. Otherwise keep it simple.
9. Do not copy rules from `fastify-best-practices`, `drizzle-orm-patterns`, `zod`; link to them.

## Workflow: adding a module/feature

1. Read `server/AGENTS.md` and `server/INSIGHTS.md`.
2. Contract in `@devdigest/shared` (Zod 3) → mirror to `client/src/vendor/shared` if the UI uses it.
3. Port(s): reuse an existing shared port, or add `ports.ts` for the module's persistence.
4. `service.ts` against ports/`container`; pure logic into `helpers.ts`.
5. `repository.ts` implementing the port (Drizzle stays here).
6. `routes.ts` thin; register in `modules/index.ts` (static registry).
7. Wire in `container.ts` if a new repo/adapter is introduced; add mock to `adapters/mocks.ts`.
8. Tests: unit service with fakes; `*.it.test.ts` for repository (testcontainers).
9. Run `pnpm typecheck`, then walk the review checklist below by hand (nothing checks imports automatically); then `/engineering-insights`.

## Review checklist

- [ ] Any `import` from an outer ring into an inner one? (service → drizzle/adapters/fastify)
- [ ] Route does more than parse → call → respond?
- [ ] Row types or `eq()/sql` leaking out of the repository?
- [ ] `new` of an adapter/repository outside `container.ts`?
- [ ] Adapter importing `modules/**`, or module importing another module's repository?
- [ ] Mock added for every new port; service tests don't need Docker?
- [ ] No re-validation of already parsed input in services?
