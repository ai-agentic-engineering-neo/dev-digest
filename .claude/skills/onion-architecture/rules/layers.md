# Layers: what each ring owns and why

## Ring 1: Domain core

**Owns:** the vocabulary of the product. Zod contracts and DTO types (`vendor/shared/contracts/*`), port
interfaces (`vendor/shared/adapters.ts`: `LLMProvider`, `GitHubClient`, `GitClient`, `CodeIndex`,
`Embedder`, `SecretsProvider`, `AuthProvider`), the review engine (`reviewer-core/src`), and pure module
logic (`findings-summary.ts`, `status.ts`, `constants.ts`).

**May import:** itself and `zod`. Nothing else.

**Why:** Tenet 4 says the core compiles and runs without infrastructure. It is also what makes the review engine
usable from the future CI runner (`agent-runner`) without dragging Fastify or Postgres along.

## Ring 2: Application

**Owns:** one use case per public service method. It loads what it needs through repositories and ports,
calls domain functions, decides what to persist, and owns the transaction boundary.

**Files:** `service.ts`, plus extracted orchestration such as `run-executor.ts`, `diff-loader.ts` and
`findings.ts`, and the row → DTO mappers in `helpers.ts`.

**May import:** ring 1, `platform/errors.ts`, `platform/config.ts` types, `db/rows.ts` (row *types* only),
its own module's `repository.ts`, and the `Container` type.

**Must not import:** `drizzle-orm`, `db/schema`, `db/client`, `fastify`, or anything in `adapters/`.

**House convention (keep it):** services take `constructor(private container: Container)`. They get
ports and cross-module repositories from container getters (`container.llm(id)`, `container.git`,
`container.agentsRepo`, `container.repoIntel`). The **only** use of `container.db` in a service is
handing it to the module's own repository: `this.repo = new XRepository(container.db)`. The container
getters return port interfaces, so the service depends on abstractions even though it holds the container.

**Why row types are allowed:** `db/rows.ts` exists so that modules can share row *shapes* without importing
another module's data layer (see its header comment). These are plain object types (`$inferSelect`) and
carry no query capability. Uncle Bob's warning is about framework structures leaking inward. A plain shape
is the "simple data structure" he allows across boundaries.
shortcut: rows pass through the application ring instead of DTOs. Switch to repositories returning DTOs
the day a row shape and its DTO start diverging in more than field names.

## Ring 3: Infrastructure

**Owns:** everything that talks to the outside world.
- `modules/<name>/repository.ts` (or `repository/`): every Drizzle query for that module's tables.
- `src/db/**`: schema, client, migrations (generated; never hand-edit), seed.
- `src/adapters/**`: implementations of the ring-1 ports (octokit, simple-git, OpenAI/Anthropic SDKs,
  ripgrep, ast-grep, dependency-cruiser, tiktoken, local secrets/auth).

**May import:** rings 1 and 2's types, `db/`, and npm SDKs. Adapters may use `db/` (both are infrastructure).

**Must not import:** `fastify`, or any feature module (`modules/**`). If an adapter needs a constant that
currently lives in a module, the constant belongs in the adapter or in ring 1.

## Ring 4: Delivery and composition

**Owns:** HTTP and wiring.
- `routes.ts`: a Fastify plugin with Zod schemas, which calls a service (logic lane) or the module repository (CRUD lane).
- `modules/index.ts` (registry) and `modules/_shared/` (`getContext`, shared param schemas).
- `platform/container.ts`: the **composition root**. It is the only place that chooses concrete classes
  (`new OctokitGitHubClient(...)`) and the only place that may import from every ring.
- `app.ts` and `server.ts`: plugins, the global error handler, boot.

**Must not:** run SQL (`drizzle-orm`, `db/schema`), contain business rules, or pass Fastify objects inward.

## Cross-module rule

A module never imports another module's `repository.ts`. Cross-cutting repositories are constructed in
the container (`container.agentsRepo`, `container.reviewRepo`) and consumed from there. To share a new
repository, add a getter to `Container`. This rule already exists in `server/AGENTS.md`, and dependency-cruiser
now checks it.

## Skipping rings is allowed

Palermo: any outer ring may call any inner ring directly. A route may call a pure domain function
(`summarizeFindings`) or the module repository (CRUD lane). The direction of a call is what matters,
not how many rings it crosses.
