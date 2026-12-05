# Layers

The dependency rule: **code in a ring may only import from rings equal or more central**. Outer knows about inner; inner is blind to outer.

## The five rings — concrete mapping

### 1. Domain core (innermost)

**Where:** `server/src/vendor/shared/` (re-exported as `@devdigest/shared`) and `reviewer-core/src/` pure modules (`grounding.ts`, scoring, assemblers).

**What belongs here:**
- Zod schemas that describe domain entities and request/response DTOs.
- Port interfaces: `LLMProvider`, `GitHubClient`, `GitClient`, `Embedder`, `CodeIndex`, `SecretsProvider`, `AuthProvider`, `RepoIntel`.
- Pure functions that compute over domain types (grounding, scoring, prompt assembly inputs).

**What does NOT belong here:**
- Fastify, Drizzle, `fs`, `octokit`, `openai`, `@anthropic-ai/sdk`.
- Any `import` from `server/src/adapters/*` or `server/src/platform/*`.
- Network, filesystem, timers, randomness that isn't passed in.

### 2. Domain services

**Where:** `server/src/modules/*/service.ts` (e.g. `modules/reviews/service.ts`, `modules/agents/service.ts`, `modules/repo-intel/service.ts`).

**What belongs here:**
- Business rules: "a run is valid if…", "a finding is kept if it is grounded…".
- Orchestration of ports via constructor-injected dependencies.

**What does NOT belong here:**
- `import { Drizzle } from 'drizzle-orm'` — go through the repository.
- `import { Octokit } from 'octokit'` — go through `GitHubClient`.
- `new OpenAIProvider()` — receive it from the container.
- Fastify request/reply objects.

### 3. Application services

**Where:** `server/src/modules/*/routes.ts` handlers and `server/src/platform/jobs.ts` (background work).

**What belongs here:**
- HTTP concerns: status codes, SSE streams, pagination, auth extraction.
- Pulling adapters off the `container`, calling the service, mapping to a response DTO.

**What does NOT belong here:**
- Business rules (push them into the service).
- Direct `db.select(...)` calls (push them into the repository).

### 4. Infrastructure / UI

**Where:** `server/src/adapters/*`, `server/src/modules/*/repository.ts`, Fastify plugins (`@fastify/cors`, `@fastify/rate-limit`, `fastify-type-provider-zod` registration).

**What belongs here:**
- The only places that mention `octokit`, `openai`, `@anthropic-ai/sdk`, `simple-git`, `ripgrep`, `drizzle-orm`, `postgres`.
- Concrete classes that **implement** ports from `@devdigest/shared`.

**What does NOT belong here:**
- Importing *another* adapter directly — go through its port on the container.

### 5. Composition root

**Where:** `server/src/platform/container.ts` (and `platform/jobs.ts` where jobs are wired).

**What belongs here:**
- Every `new <Adapter>(...)` in the server package.
- `ContainerOverrides` so tests swap concrete adapters for fakes.

## Forbidden import matrix

| From ↓  To →                  | shared | reviewer-core | modules/*/service | modules/*/repo | modules/*/routes | adapters/* | platform/ |
|------------------------------|:------:|:-------------:|:-----------------:|:--------------:|:----------------:|:----------:|:---------:|
| `@devdigest/shared`          | OK     | ❌            | ❌                | ❌             | ❌               | ❌         | ❌        |
| `reviewer-core/*`            | OK     | OK            | ❌                | ❌             | ❌               | ❌         | ❌        |
| `modules/*/service.ts`       | OK     | OK            | OK (same module)  | OK (own repo)  | ❌               | ❌         | OK (types only) |
| `modules/*/repository.ts`    | OK     | ❌            | ❌                | OK (same)      | ❌               | ❌         | OK (db type) |
| `modules/*/routes.ts`        | OK     | OK            | OK                | ❌ (via service)| OK (same)       | ❌         | OK        |
| `adapters/*`                 | OK (impl port) | ❌    | ❌                | ❌             | ❌               | OK (same)  | ❌        |
| `platform/container.ts`      | OK     | OK            | OK                | OK             | ❌               | OK         | OK        |

"❌" = import is a layering violation. If one is actually needed, that is a signal that a port is missing and should be added to `@devdigest/shared`.

## Smell checklist when you open a file

- [ ] Service imports an `adapters/*` path → **violation**. Introduce a port.
- [ ] Service imports `drizzle-orm` or `db` client → **violation**. Introduce a repository.
- [ ] Route handler contains >20 lines of non-HTTP logic → **move into service**.
- [ ] Adapter imports another adapter → **violation**. Depend on its port, let the container wire.
- [ ] `new SomeAdapter(` outside `platform/container.ts` → **violation**. Only the composition root constructs.
- [ ] Zod schema defined inside `adapters/*` → **move to `@devdigest/shared`**.
