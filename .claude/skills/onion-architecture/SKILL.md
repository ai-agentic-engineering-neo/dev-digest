---
name: onion-architecture
description: "Enforces Onion / Clean architecture in the DevDigest backend (Fastify 5, Drizzle ORM, Zod, TypeScript). Use when adding a module, route, service, repository, adapter, or wiring in the DI container — anything under server/src/{modules,adapters,platform}. Codifies the dependency rule (outer depends on inner, never reverse), the ports-in-shared / impl-in-adapters pattern, repository isolation of Drizzle, Zod at the edge as the DTO boundary, and the single composition root in platform/container.ts. Trigger terms: onion architecture, clean architecture, hexagonal, ports and adapters, dependency rule, composition root, repository pattern, DI container, domain service, adapter, module boundary."
metadata:
  tags: architecture, onion, clean, hexagonal, fastify, drizzle, zod, typescript, backend, ports-adapters, dependency-inversion
---

# Onion Architecture — DevDigest Backend

## When to use

Load this skill before:
- Creating or modifying anything in `server/src/modules/*`, `server/src/adapters/*`, or `server/src/platform/*`.
- Adding a new external integration (LLM, GitHub, git, embeddings, storage).
- Adding a Drizzle query in a module.
- Reviewing a PR that touches cross-layer boundaries.
- Discussing "where should this code live?"

Skip for: pure frontend work, scripts, documentation-only changes.

## Core principle

**Dependencies point inward.** Outer rings depend on interfaces defined by inner rings. The domain never knows about Fastify, Drizzle, OpenAI, or GitHub.

```
             ┌──────────────────────────────────────────┐
             │ Infrastructure / UI                      │  ← outermost
             │   adapters/{llm,github,git,secrets,…}    │
             │   Fastify routes, Drizzle queries        │
             │  ┌────────────────────────────────────┐  │
             │  │ Application services               │  │
             │  │   modules/*/routes.ts handlers     │  │
             │  │   platform/jobs.ts orchestration   │  │
             │  │  ┌──────────────────────────────┐  │  │
             │  │  │ Domain services              │  │  │
             │  │  │   modules/*/service.ts       │  │  │
             │  │  │  ┌────────────────────────┐  │  │  │
             │  │  │  │ Domain core            │  │  │  │  ← innermost
             │  │  │  │   @devdigest/shared    │  │  │  │
             │  │  │  │   reviewer-core/ pure  │  │  │  │
             │  │  │  └────────────────────────┘  │  │  │
             │  │  └──────────────────────────────┘  │  │
             │  └────────────────────────────────────┘  │
             │   Composition root: platform/container.ts│
             └──────────────────────────────────────────┘
```

## Layer map (DevDigest-specific)

| Ring | Location | Imports from | Never imports |
|---|---|---|---|
| **Domain core** | `@devdigest/shared` (Zod contracts, port interfaces), `reviewer-core/` pure fns | stdlib only | Fastify, Drizzle, `fs`, `octokit`, any adapter |
| **Domain services** | `modules/*/service.ts`, `modules/repo-intel/service.ts` | core, ports (interfaces) | adapters, Fastify, `db` client directly |
| **Application services** | `modules/*/routes.ts` handlers, `platform/jobs.ts` | domain + ports | adapter concrete classes |
| **Infrastructure** | `adapters/*`, `modules/*/repository.ts`, Fastify plugins | adapter SDKs, Drizzle, `db` | other adapters directly (go via port) |
| **Composition root** | `platform/container.ts` | everything | *(it wires)* |

## Rules at a glance

1. **No inward adapter imports.** Service files import only from `@devdigest/shared` interfaces, never `../../adapters/*`.
2. **Ports live in `@devdigest/shared`.** Every adapter implements an interface from there — `LLMProvider`, `GitHubClient`, `GitClient`, `Embedder`, `CodeIndex`, `SecretsProvider`, `AuthProvider`.
3. **Repositories own Drizzle.** `modules/*/repository.ts` is the only place a module touches `db`. Services receive the repo, never the raw `Db`. Routes never touch Drizzle.
4. **Zod schemas are the DTO boundary.** Parse at the edge via `fastify-type-provider-zod`; hand validated DTOs into services. Domain types are `z.infer<typeof schema>` — never duplicated by hand.
5. **One composition root.** All `new SomeAdapter()` lives in `platform/container.ts`. Tests swap via `ContainerOverrides`.
6. **`@devdigest/shared` and `reviewer-core/` stay pure.** No Fastify, no Drizzle, no network, no filesystem.
7. **Cross-module calls go through the container.** Module A uses `container.someService`, not `import from ../../moduleB/internal`.
8. **Enforcement: dependency-cruiser.** The ruleset in `rules/enforcement.md` is mechanically checkable; wire it into CI.

## Reading order

- New to the codebase? [`rules/layers.md`](rules/layers.md) → [`rules/ports-adapters.md`](rules/ports-adapters.md) → [`examples.md`](examples.md)
- Adding a module? [`rules/routes.md`](rules/routes.md) → [`rules/repositories.md`](rules/repositories.md) → [`rules/container-di.md`](rules/container-di.md)
- Adding an integration? [`rules/ports-adapters.md`](rules/ports-adapters.md) → [`rules/container-di.md`](rules/container-di.md)
- Setting up CI checks? [`rules/enforcement.md`](rules/enforcement.md)
- Looking up a source? [`references.md`](references.md)

## Rule files

- [rules/layers.md](rules/layers.md) — the five rings, mapping table, forbidden imports
- [rules/ports-adapters.md](rules/ports-adapters.md) — interface in `@devdigest/shared`, impl in `adapters/*`
- [rules/repositories.md](rules/repositories.md) — Drizzle isolation, service↔repo contract
- [rules/routes.md](rules/routes.md) — Fastify as application layer, Zod at the edge
- [rules/container-di.md](rules/container-di.md) — composition root, `ContainerOverrides` for tests
- [rules/enforcement.md](rules/enforcement.md) — dependency-cruiser onion ruleset

## Non-goals

- Not a rewrite. The project is already ~80% aligned; this skill codifies and defends the structure.
- No DDD aggregates / entities ceremony — `@devdigest/shared` Zod types are our value objects.
- No framework-agnostic use-case classes. Fastify route handlers *are* the application layer here.
- No Nest-style decorators or `InversifyJS`. The hand-rolled `Container` is the DI mechanism.
