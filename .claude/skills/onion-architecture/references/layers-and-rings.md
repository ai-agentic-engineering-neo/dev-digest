# Rings and dependency matrix

## Mapping to this repo

| Ring | Contents | Files |
|---|---|---|
| 1 Domain | Entities/contracts, invariants, pure functions | `src/vendor/shared/**`, `reviewer-core/**`, `modules/*/helpers.ts`, `constants.ts`, `status.ts`-style pure files |
| 2 Ports | Interfaces owned by the core | `LLMProvider`, `GitHubClient`, `GitClient`, `CodeIndex`, `Embedder`, `SecretsProvider`, `AuthProvider` in `@devdigest/shared`; `modules/<m>/ports.ts` for persistence |
| 3 Application | Use-cases coordinating ports | `modules/*/service.ts`, `modules/reviews/run-executor.ts` |
| 4 Infrastructure | Implementations of ports | `modules/*/repository.ts`, `adapters/**`, `db/**`, `platform/jobs.ts`, `platform/sse.ts` |
| 5 Presentation / composition | HTTP + DI wiring | `modules/*/routes.ts`, `modules/index.ts`, `platform/container.ts`, `app.ts`, `server.ts` |

Palermo places UI, infrastructure and tests all at the outer edge: "the outer layer is reserved for things that change often". Tests couple to the core; the core never couples to tests.

## Dependency matrix (row may import column)

| from \ to | domain | ports | service | repository | adapters | db/drizzle | fastify | routes |
|---|---|---|---|---|---|---|---|---|
| domain (`helpers`, shared, reviewer-core) | ✔ | – | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| ports | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |
| service | ✔ | ✔ | own module only | ✘ (via port) | ✘ (via `container`) | ✘ | ✘ | ✘ |
| repository | ✔ | ✔ | ✘ | own | ✘ | ✔ | ✘ | ✘ |
| adapter | ✔ | ✔ | ✘ | ✘ | own | ✘ | ✘ | ✘ |
| routes | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✔ | own |
| container (composition root) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ | ✘ |

`✘ (via port)`: the service holds the repository as an interface injected by the container; it does not import the concrete class (type-only import of the interface from `ports.ts` is fine).

## Traditional layers vs onion (why this is not "routes → service → db")

In classic layering each layer calls the one below, so business logic ends up coupled to data access. In the onion, the repository **implements an interface the core owns**, so the database depends on the application, not the reverse. The folder shapes can look the same; the direction of imports is what differs.

## Grandfathered code

Existing `polling`, `pulls`, `settings`, `workspace` (routes-only, direct Drizzle) and `repo-intel/service.ts` (imports adapters directly) predate this skill. Do not copy them. Do not refactor them as part of unrelated work; the baseline in [enforcement.md](enforcement.md) records them.

## When NOT to add a port

Palermo: the style suits long-lived business applications, not tiny ones. Add a port only when the technology may change, tests need a fake, or several implementations exist. A one-off pure helper does not need an interface.
